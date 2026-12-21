import { EMPTY, of } from "rxjs";
import { NgbModal } from "@ng-bootstrap/ng-bootstrap";

import { MappingsComponent } from "./mappings.component";
import { ConfirmDialogComponent } from "../../dialogs/confirm-dialog/confirm-dialog.component";
import { WiremockService } from "../../services/wiremock.service";
import { WebSocketService } from "../../services/web-socket.service";
import { MessageService } from "../message/message.service";
import { TabSelectionService } from "../../services/tab-selection.service";
import { AutoRefreshService } from "../../services/auto-refresh.service";
import { StubMapping } from "../../model/wiremock/stub-mapping";
import { ListStubMappingsResult } from "../../model/wiremock/list-stub-mappings-result";

describe("MappingsComponent delete confirmation", () => {
  let component: MappingsComponent;
  let wiremockService: jasmine.SpyObj<WiremockService>;
  let modalService: NgbModal;
  let confirmSpy: jasmine.Spy;

  const mapping = (id: string, name: string): StubMapping =>
    new StubMapping().deserialize(<any>{
      id: id,
      uuid: id,
      name: name,
      request: { method: "GET", url: "/" + id },
      response: { status: 200, bodyFileName: id + ".json" },
    });

  beforeEach(() => {
    wiremockService = jasmine.createSpyObj<WiremockService>("WiremockService", [
      "deleteMapping",
      "deleteAllMappings",
      "deleteFile",
    ]);
    wiremockService.deleteMapping.and.returnValue(of({} as any));
    wiremockService.deleteAllMappings.and.returnValue(of({} as any));
    wiremockService.deleteFile.and.returnValue(of(undefined));

    modalService = {} as NgbModal;
    confirmSpy = spyOn(ConfirmDialogComponent, "open");

    component = new MappingsComponent(
      wiremockService,
      {} as WebSocketService,
      jasmine.createSpyObj<MessageService>("MessageService", ["setMessage"]),
      {} as TabSelectionService,
      {} as AutoRefreshService,
      modalService
    );
  });

  describe("remove mapping", () => {
    it("does not delete before the user confirmed", () => {
      confirmSpy.and.returnValue(EMPTY);

      component.removeMapping(mapping("a", "My mapping"));

      expect(confirmSpy).toHaveBeenCalledTimes(1);
      expect(wiremockService.deleteMapping).not.toHaveBeenCalled();
    });

    it("names the mapping in the confirmation", () => {
      confirmSpy.and.returnValue(EMPTY);

      component.removeMapping(mapping("a", "My mapping"));

      const [usedModalService, options] = confirmSpy.calls.mostRecent().args;
      expect(usedModalService).toBe(modalService);
      expect(options.message).toContain("My mapping");
    });

    it("deletes the same mapping once confirmed", () => {
      confirmSpy.and.returnValue(of(undefined));

      component.removeMapping(mapping("a", "My mapping"));

      expect(wiremockService.deleteMapping).toHaveBeenCalledOnceWith("a");
    });

    it("does nothing when cancelled", () => {
      confirmSpy.and.returnValue(EMPTY);

      component.removeMapping(mapping("a", "My mapping"));

      expect(wiremockService.deleteMapping).not.toHaveBeenCalled();
      expect(wiremockService.deleteAllMappings).not.toHaveBeenCalled();
    });
  });

  describe("remove all mappings", () => {
    beforeEach(() => {
      component.result = new ListStubMappingsResult();
      component.result.mappings = [mapping("a", "A"), mapping("b", "B"), mapping("c", "C")];
    });

    it("does not delete before the user confirmed", () => {
      confirmSpy.and.returnValue(EMPTY);

      component.removeAllMappings();

      expect(confirmSpy).toHaveBeenCalledTimes(1);
      expect(wiremockService.deleteAllMappings).not.toHaveBeenCalled();
    });

    it("names the number of mappings in the confirmation", () => {
      confirmSpy.and.returnValue(EMPTY);

      component.removeAllMappings();

      expect(confirmSpy.calls.mostRecent().args[1].message).toContain("3 mappings");
    });

    it("deletes all mappings once confirmed", () => {
      confirmSpy.and.returnValue(of(undefined));

      component.removeAllMappings();

      expect(wiremockService.deleteAllMappings).toHaveBeenCalledTimes(1);
    });
  });

  describe("delete body file while editing", () => {
    beforeEach(() => {
      component.bodyFileName = "a.json";
    });

    it("does not delete before the user confirmed", () => {
      confirmSpy.and.returnValue(EMPTY);

      component.deleteFile();

      expect(confirmSpy).toHaveBeenCalledTimes(1);
      expect(confirmSpy.calls.mostRecent().args[1].message).toContain("a.json");
      expect(wiremockService.deleteFile).not.toHaveBeenCalled();
    });

    it("deletes the same file once confirmed", () => {
      confirmSpy.and.returnValue(of(undefined));

      component.deleteFile();

      expect(wiremockService.deleteFile).toHaveBeenCalledOnceWith("a.json");
    });

    it("does not ask when there is no body file", () => {
      component.bodyFileName = undefined;

      component.deleteFile();

      expect(confirmSpy).not.toHaveBeenCalled();
      expect(wiremockService.deleteFile).not.toHaveBeenCalled();
    });
  });
});
