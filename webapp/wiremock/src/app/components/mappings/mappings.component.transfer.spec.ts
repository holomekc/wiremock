import { EMPTY, of, throwError } from "rxjs";
import { NgbModal } from "@ng-bootstrap/ng-bootstrap";

import { MappingsComponent } from "./mappings.component";
import { ConfirmDialogComponent } from "../../dialogs/confirm-dialog/confirm-dialog.component";
import { ImportMappingsComponent } from "../../dialogs/import-mappings/import-mappings.component";
import { WiremockService } from "../../services/wiremock.service";
import { WebSocketService } from "../../services/web-socket.service";
import { MessageService, MessageType } from "../message/message.service";
import { TabSelectionService } from "../../services/tab-selection.service";
import { AutoRefreshService } from "../../services/auto-refresh.service";
import { StubMapping } from "../../model/wiremock/stub-mapping";
import { ListStubMappingsResult } from "../../model/wiremock/list-stub-mappings-result";
import { ImportOptions } from "../../model/wiremock/mapping-transfer";
import { LoginService } from "../../services/login.service";

describe("MappingsComponent import and export", () => {
  let component: MappingsComponent;
  let wiremockService: jasmine.SpyObj<WiremockService>;
  let messageService: jasmine.SpyObj<MessageService>;
  let modalService: NgbModal;
  let importDialog: jasmine.Spy;
  let confirmDialog: jasmine.Spy;

  const mapping = (id: string, name?: string): StubMapping =>
    new StubMapping().deserialize(<any>{
      uuid: id,
      name,
      request: { method: "GET", url: "/" + id },
      response: { status: 200 },
    });
  const file = (content: string, name = "import.json"): File => new File([content], name, { type: "application/json" });
  const lastMessage = () => messageService.setMessage.calls.mostRecent().args[0];
  // Reading a File is asynchronous: wait until the component reacted, at most a second.
  const settled = async (done: () => boolean = () => false) => {
    for (let i = 0; i < 100 && !done(); i++) {
      await new Promise(resolve => setTimeout(resolve, 10));
    }
  };
  const dialogOpened = () => importDialog.calls.count() > 0;
  const messageShown = () => messageService.setMessage.calls.count() > 0;

  const imported = [
    { id: "a", request: { url: "/a" } },
    { id: "n", request: { url: "/n" } },
  ];

  beforeEach(() => {
    wiremockService = jasmine.createSpyObj<WiremockService>("WiremockService", ["downloadMappings", "importMappings"]);
    wiremockService.downloadMappings.and.returnValue(of(1));
    wiremockService.importMappings.and.returnValue(of(undefined));
    messageService = jasmine.createSpyObj<MessageService>("MessageService", ["setMessage"]);
    modalService = {} as NgbModal;
    importDialog = spyOn(ImportMappingsComponent, "open");
    confirmDialog = spyOn(ConfirmDialogComponent, "open");

    component = new MappingsComponent(
      wiremockService,
      {} as WebSocketService,
      messageService,
      {} as TabSelectionService,
      {} as AutoRefreshService,
      modalService
    );
    component.result = new ListStubMappingsResult().withMappings([mapping("a"), mapping("b")]);
  });

  describe("export", () => {
    it("exports all mappings", () => {
      component.exportAllMappings();

      expect(wiremockService.downloadMappings).toHaveBeenCalledOnceWith("all", undefined);
    });

    it("exports the selected mapping named by its title", () => {
      component.exportMapping(mapping("b", "My mapping"));

      expect(wiremockService.downloadMappings).toHaveBeenCalledOnceWith("My mapping", ["b"]);
    });

    it("shows an error when the export fails", () => {
      wiremockService.downloadMappings.and.returnValue(throwError(() => ({ status: 500, message: "boom" })));

      component.exportAllMappings();

      expect(lastMessage().type).toBe(MessageType.ERROR);
    });
  });

  describe("import", () => {
    it("shows the preview with the existing ids and imports with the chosen options", async () => {
      const options: ImportOptions = { duplicatePolicy: "IGNORE", deleteAllNotInImport: false };
      importDialog.and.returnValue(of(options));

      component.importMappingsFromFile(file(JSON.stringify({ mappings: imported })));
      await settled(messageShown);

      expect(importDialog).toHaveBeenCalledOnceWith(modalService, "import.json", imported, ["a", "b"]);
      expect(confirmDialog).not.toHaveBeenCalled();
      expect(wiremockService.importMappings).toHaveBeenCalledOnceWith({ mappings: imported, importOptions: options });
      expect(lastMessage().type).toBe(MessageType.INFO);
      expect(lastMessage().message).toContain("2");
    });

    it("does not import when the preview is cancelled", async () => {
      importDialog.and.returnValue(EMPTY);

      component.importMappingsFromFile(file(JSON.stringify(imported)));
      await settled(dialogOpened);

      expect(wiremockService.importMappings).not.toHaveBeenCalled();
    });

    it("asks again before removing mappings that are not in the file", async () => {
      importDialog.and.returnValue(of(<ImportOptions>{ duplicatePolicy: "OVERWRITE", deleteAllNotInImport: true }));
      confirmDialog.and.returnValue(EMPTY);

      component.importMappingsFromFile(file(JSON.stringify(imported)));
      await settled(() => confirmDialog.calls.count() > 0);

      expect(confirmDialog).toHaveBeenCalledTimes(1);
      expect(confirmDialog.calls.mostRecent().args[1].message).toContain("1");
      expect(wiremockService.importMappings).not.toHaveBeenCalled();
    });

    it("imports with removal once confirmed", async () => {
      const options: ImportOptions = { duplicatePolicy: "OVERWRITE", deleteAllNotInImport: true };
      importDialog.and.returnValue(of(options));
      confirmDialog.and.returnValue(of(undefined));

      component.importMappingsFromFile(file(JSON.stringify(imported)));
      await settled(messageShown);

      expect(wiremockService.importMappings).toHaveBeenCalledOnceWith({ mappings: imported, importOptions: options });
    });

    it("explains a file that cannot be imported without asking anything", async () => {
      component.importMappingsFromFile(file("{ broken"));
      await settled(messageShown);

      expect(importDialog).not.toHaveBeenCalled();
      expect(lastMessage().type).toBe(MessageType.ERROR);
      expect(lastMessage().message).toContain("import.json");
      expect(lastMessage().message).toContain("not valid JSON");
    });

    it("shows what the server rejected", async () => {
      importDialog.and.returnValue(of(<ImportOptions>{ duplicatePolicy: "OVERWRITE", deleteAllNotInImport: false }));
      wiremockService.importMappings.and.returnValue(
        throwError(() => ({
          status: 422,
          message: "Http failure response: 422",
          error: { errors: [{ title: "Error parsing JSON", detail: 'Unrecognized field "foo"' }] },
        }))
      );

      component.importMappingsFromFile(file(JSON.stringify(imported)));
      await settled(messageShown);

      expect(lastMessage().type).toBe(MessageType.ERROR);
      expect(lastMessage().message).toContain("Unrecognized field");
    });

    it("imports a dropped json file", async () => {
      importDialog.and.returnValue(EMPTY);
      const dropped = file(JSON.stringify(imported), "dropped.json");
      const event = { preventDefault: jasmine.createSpy(), dataTransfer: { files: [dropped], types: ["Files"] } };

      component.onDrop(<any>event);
      await settled(dialogOpened);

      expect(event.preventDefault).toHaveBeenCalled();
      expect(importDialog.calls.mostRecent().args[1]).toBe("dropped.json");
    });

    it("ignores drops for read-only users", async () => {
      component = new MappingsComponent(
        wiremockService,
        {} as WebSocketService,
        messageService,
        {} as TabSelectionService,
        {} as AutoRefreshService,
        modalService,
        { isReadOnly: () => true } as LoginService
      );
      const event = {
        preventDefault: jasmine.createSpy(),
        dataTransfer: { files: [file(JSON.stringify(imported))], types: ["Files"] },
      };

      component.onDragOver(<any>event);
      component.onDrop(<any>event);
      await settled(() => false);

      expect(component.importDropActive).toBeFalse();
      expect(importDialog).not.toHaveBeenCalled();
    });

    it("ignores drops while editing", async () => {
      component.editMode = component.EDIT;
      const event = {
        preventDefault: jasmine.createSpy(),
        dataTransfer: { files: [file(JSON.stringify(imported))], types: ["Files"] },
      };

      component.onDrop(<any>event);
      await settled(() => false);

      expect(importDialog).not.toHaveBeenCalled();
    });
  });
});
