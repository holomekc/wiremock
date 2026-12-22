import { TestBed } from "@angular/core/testing";
import { EMPTY, of, throwError } from "rxjs";
import { NgbModal } from "@ng-bootstrap/ng-bootstrap";

import { MappingListActions } from "./mapping-list-actions.service";
import { ConfirmDialogComponent } from "../../dialogs/confirm-dialog/confirm-dialog.component";
import { ImportMappingsComponent } from "../../dialogs/import-mappings/import-mappings.component";
import { WiremockService } from "../../services/wiremock.service";
import { MessageService, MessageType } from "../message/message.service";
import { ImportOptions } from "../../model/wiremock/mapping-transfer";

describe("MappingListActions", () => {
  let actions: MappingListActions;
  let wiremockService: jasmine.SpyObj<WiremockService>;
  let messageService: jasmine.SpyObj<MessageService>;
  let modalService: NgbModal;
  let importDialog: jasmine.Spy;
  let confirmDialog: jasmine.Spy;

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
    wiremockService = jasmine.createSpyObj<WiremockService>("WiremockService", [
      "downloadMappings",
      "importMappings",
      "saveMappings",
      "resetMappings",
      "resetScenarios",
      "deleteAllMappings",
    ]);
    wiremockService.downloadMappings.and.returnValue(of(1));
    wiremockService.importMappings.and.returnValue(of(undefined));
    messageService = jasmine.createSpyObj<MessageService>("MessageService", ["setMessage"]);
    modalService = {} as NgbModal;
    importDialog = spyOn(ImportMappingsComponent, "open");
    confirmDialog = spyOn(ConfirmDialogComponent, "open");

    TestBed.configureTestingModule({
      providers: [
        { provide: WiremockService, useValue: wiremockService },
        { provide: MessageService, useValue: messageService },
        { provide: NgbModal, useValue: modalService },
      ],
    });
    actions = TestBed.inject(MappingListActions);
  });

  it("saves all mappings to files at once", () => {
    wiremockService.saveMappings.and.returnValue(of({} as any));

    actions.saveToFiles();

    expect(wiremockService.saveMappings).toHaveBeenCalledTimes(1);
    expect(lastMessage().type).toBe(MessageType.INFO);
  });

  const confirmed: { name: string; run: () => void; call: "resetMappings" | "resetScenarios" | "deleteAllMappings" }[] =
    [
      { name: "resets mappings", run: () => actions.resetMappings(), call: "resetMappings" },
      { name: "resets scenarios", run: () => actions.resetScenarios(), call: "resetScenarios" },
      { name: "removes all", run: () => actions.removeAll(3), call: "deleteAllMappings" },
    ];
  confirmed.forEach(({ name, run, call }) => {
    it(`${name} only once confirmed`, () => {
      wiremockService[call].and.returnValue(of({} as any));
      confirmDialog.and.returnValue(EMPTY);
      run();
      expect(confirmDialog).toHaveBeenCalledTimes(1);
      expect(wiremockService[call]).not.toHaveBeenCalled();
      expect(messageService.setMessage).not.toHaveBeenCalled();

      confirmDialog.and.returnValue(of(undefined));
      run();
      expect(wiremockService[call]).toHaveBeenCalledTimes(1);
      expect(lastMessage().type).toBe(MessageType.INFO);
    });
  });

  it("names the number of mappings that get removed", () => {
    confirmDialog.and.returnValue(EMPTY);

    actions.removeAll(3);

    expect(confirmDialog.calls.mostRecent().args[1].message).toContain("3 mappings");
  });

  describe("export", () => {
    it("exports all mappings", () => {
      actions.export();

      expect(wiremockService.downloadMappings).toHaveBeenCalledOnceWith("all", undefined);
    });

    it("exports single mappings", () => {
      actions.export("My mapping", ["b"]);

      expect(wiremockService.downloadMappings).toHaveBeenCalledOnceWith("My mapping", ["b"]);
    });

    it("shows an error when the export fails", () => {
      wiremockService.downloadMappings.and.returnValue(throwError(() => ({ status: 500, message: "boom" })));

      actions.export();

      expect(lastMessage().type).toBe(MessageType.ERROR);
    });
  });

  describe("import", () => {
    it("shows the preview with the existing ids and imports with the chosen options", async () => {
      const options: ImportOptions = { duplicatePolicy: "IGNORE", deleteAllNotInImport: false };
      importDialog.and.returnValue(of(options));

      actions.import(file(JSON.stringify({ mappings: imported })), ["a", "b"]);
      await settled(messageShown);

      expect(importDialog).toHaveBeenCalledOnceWith(modalService, "import.json", imported, ["a", "b"]);
      expect(confirmDialog).not.toHaveBeenCalled();
      expect(wiremockService.importMappings).toHaveBeenCalledOnceWith({ mappings: imported, importOptions: options });
      expect(lastMessage().type).toBe(MessageType.INFO);
      expect(lastMessage().message).toContain("2");
    });

    it("does not import when the preview is cancelled", async () => {
      importDialog.and.returnValue(EMPTY);

      actions.import(file(JSON.stringify(imported)), ["a", "b"]);
      await settled(dialogOpened);

      expect(wiremockService.importMappings).not.toHaveBeenCalled();
    });

    it("asks again before removing mappings that are not in the file", async () => {
      importDialog.and.returnValue(of(<ImportOptions>{ duplicatePolicy: "OVERWRITE", deleteAllNotInImport: true }));
      confirmDialog.and.returnValue(EMPTY);

      actions.import(file(JSON.stringify(imported)), ["a", "b"]);
      await settled(() => confirmDialog.calls.count() > 0);

      expect(confirmDialog).toHaveBeenCalledTimes(1);
      expect(confirmDialog.calls.mostRecent().args[1].message).toContain("1");
      expect(wiremockService.importMappings).not.toHaveBeenCalled();
    });

    it("imports with removal once confirmed", async () => {
      const options: ImportOptions = { duplicatePolicy: "OVERWRITE", deleteAllNotInImport: true };
      importDialog.and.returnValue(of(options));
      confirmDialog.and.returnValue(of(undefined));

      actions.import(file(JSON.stringify(imported)), ["a", "b"]);
      await settled(messageShown);

      expect(wiremockService.importMappings).toHaveBeenCalledOnceWith({ mappings: imported, importOptions: options });
    });

    it("explains a file that cannot be imported without asking anything", async () => {
      actions.import(file("{ broken"), ["a", "b"]);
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

      actions.import(file(JSON.stringify(imported)), ["a", "b"]);
      await settled(messageShown);

      expect(lastMessage().type).toBe(MessageType.ERROR);
      expect(lastMessage().message).toContain("Unrecognized field");
    });
  });
});
