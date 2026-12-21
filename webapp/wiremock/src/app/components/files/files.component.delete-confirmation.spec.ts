import { EMPTY, of } from "rxjs";
import { NgbModal } from "@ng-bootstrap/ng-bootstrap";

import { FilesComponent } from "./files.component";
import { ConfirmDialogComponent } from "../../dialogs/confirm-dialog/confirm-dialog.component";
import { WiremockService } from "../../services/wiremock.service";
import { WebSocketService } from "../../services/web-socket.service";
import { MessageService } from "../message/message.service";
import { AutoRefreshService } from "../../services/auto-refresh.service";
import { File as WmFile } from "../../model/wiremock/file";

describe("FilesComponent delete confirmation", () => {
  let component: FilesComponent;
  let wiremockService: jasmine.SpyObj<WiremockService>;
  let modalService: NgbModal;
  let confirmSpy: jasmine.Spy;

  beforeEach(() => {
    wiremockService = jasmine.createSpyObj<WiremockService>("WiremockService", ["deleteFile"]);
    wiremockService.deleteFile.and.returnValue(of(undefined));

    modalService = {} as NgbModal;
    confirmSpy = spyOn(ConfirmDialogComponent, "open");

    component = new FilesComponent(
      wiremockService,
      jasmine.createSpyObj<MessageService>("MessageService", ["setMessage"]),
      {} as WebSocketService,
      {} as AutoRefreshService,
      modalService
    );
  });

  it("does not delete before the user confirmed", () => {
    confirmSpy.and.returnValue(EMPTY);

    component.deleteFile(new WmFile("some/folder/body.json"));

    expect(confirmSpy).toHaveBeenCalledTimes(1);
    expect(wiremockService.deleteFile).not.toHaveBeenCalled();
  });

  it("names the file in the confirmation", () => {
    confirmSpy.and.returnValue(EMPTY);

    component.deleteFile(new WmFile("some/folder/body.json"));

    const [usedModalService, options] = confirmSpy.calls.mostRecent().args;
    expect(usedModalService).toBe(modalService);
    expect(options.message).toContain("some/folder/body.json");
  });

  it("deletes the same file once confirmed", () => {
    confirmSpy.and.returnValue(of(undefined));

    component.deleteFile(new WmFile("some/folder/body.json"));

    expect(wiremockService.deleteFile).toHaveBeenCalledOnceWith("some/folder/body.json");
  });

  it("does nothing when cancelled", () => {
    confirmSpy.and.returnValue(EMPTY);

    component.deleteFile(new WmFile("body.json"));

    expect(wiremockService.deleteFile).not.toHaveBeenCalled();
  });
});
