import { EMPTY, of } from "rxjs";
import { NgbModal } from "@ng-bootstrap/ng-bootstrap";

import { MappingsComponent } from "./mappings.component";
import { FileNameComponent } from "../../dialogs/file-name/file-name.component";
import { WiremockService } from "../../services/wiremock.service";
import { WebSocketService } from "../../services/web-socket.service";
import { MessageService } from "../message/message.service";
import { TabSelectionService } from "../../services/tab-selection.service";
import { AutoRefreshService } from "../../services/auto-refresh.service";

describe("MappingsComponent body file name dialog", () => {
  let component: MappingsComponent;
  let wiremockService: jasmine.SpyObj<WiremockService>;
  let messageService: jasmine.SpyObj<MessageService>;
  let fileNameSpy: jasmine.Spy;

  const fileInput = (name: string) => ({ target: { files: [new File(["x"], name)] } });

  beforeEach(() => {
    wiremockService = jasmine.createSpyObj<WiremockService>("WiremockService", ["uploadFile"]);
    wiremockService.uploadFile.and.returnValue(of(undefined) as any);
    messageService = jasmine.createSpyObj<MessageService>("MessageService", ["setMessage"]);

    fileNameSpy = spyOn(FileNameComponent, "open");

    component = new MappingsComponent(
      wiremockService,
      {} as WebSocketService,
      messageService,
      {} as TabSelectionService,
      {} as AutoRefreshService,
      {} as NgbModal
    );
  });

  it("shows no message and uploads nothing when the name dialog is cancelled", () => {
    fileNameSpy.and.returnValue(EMPTY);

    component.uploadFile(fileInput("body.json"));

    expect(fileNameSpy.calls.mostRecent().args[1]).toBe("body.json");
    expect(wiremockService.uploadFile).not.toHaveBeenCalled();
    expect(messageService.setMessage).not.toHaveBeenCalled();
  });

  it("uploads under the chosen name", () => {
    fileNameSpy.and.returnValue(of("folder/other.json"));

    component.uploadFile(fileInput("body.json"));

    expect(wiremockService.uploadFile).toHaveBeenCalledOnceWith(jasmine.any(File), "folder/other.json");
  });
});
