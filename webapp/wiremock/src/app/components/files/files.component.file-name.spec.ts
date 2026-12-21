import { EMPTY, of } from "rxjs";
import { NgbModal } from "@ng-bootstrap/ng-bootstrap";

import { FilesComponent, State } from "./files.component";
import { FileNameComponent } from "../../dialogs/file-name/file-name.component";
import { WiremockService } from "../../services/wiremock.service";
import { WebSocketService } from "../../services/web-socket.service";
import { MessageService } from "../message/message.service";
import { AutoRefreshService } from "../../services/auto-refresh.service";
import { File as WmFile } from "../../model/wiremock/file";

describe("FilesComponent file name dialog", () => {
  let component: FilesComponent;
  let wiremockService: jasmine.SpyObj<WiremockService>;
  let messageService: jasmine.SpyObj<MessageService>;
  let fileNameSpy: jasmine.Spy;

  const fileInput = (name: string) => ({ target: { files: [new File(["x"], name)] } });

  beforeEach(() => {
    wiremockService = jasmine.createSpyObj<WiremockService>("WiremockService", [
      "uploadFile",
      "uploadFileByData",
      "deleteFile",
    ]);
    wiremockService.uploadFile.and.returnValue(of(undefined) as any);
    wiremockService.uploadFileByData.and.returnValue(of(undefined) as any);
    wiremockService.deleteFile.and.returnValue(of(undefined));
    messageService = jasmine.createSpyObj<MessageService>("MessageService", ["setMessage"]);

    fileNameSpy = spyOn(FileNameComponent, "open");

    component = new FilesComponent(
      wiremockService,
      messageService,
      {} as WebSocketService,
      {} as AutoRefreshService,
      {} as NgbModal
    );
  });

  describe("upload", () => {
    it("shows no message and uploads nothing when the name dialog is cancelled", () => {
      fileNameSpy.and.returnValue(EMPTY);

      component.uploadFile(fileInput("a.json"));

      expect(fileNameSpy.calls.mostRecent().args[1]).toBe("a.json");
      expect(wiremockService.uploadFile).not.toHaveBeenCalled();
      expect(messageService.setMessage).not.toHaveBeenCalled();
    });

    it("uploads under the chosen name", () => {
      fileNameSpy.and.returnValue(of("folder/b.json"));

      component.uploadFile(fileInput("a.json"));

      expect(wiremockService.uploadFile).toHaveBeenCalledOnceWith(jasmine.any(File), "folder/b.json");
      expect(component.activeItemId).toBe("folder/b.json");
    });
  });

  describe("save an edited file", () => {
    let file: WmFile;

    beforeEach(() => {
      file = new WmFile("a.json");
      file._content = "{}";
      component.editFile(file);
      component.editorValueChange('{"changed":true}');
    });

    it("keeps editing with the changes when the name dialog is cancelled", () => {
      fileNameSpy.and.returnValue(EMPTY);

      component.saveEditFile(file);

      expect(component.state).toBe(State.EDIT);
      expect(component.editorContent).toBe('{"changed":true}');
      expect(wiremockService.uploadFileByData).not.toHaveBeenCalled();
      expect(messageService.setMessage).not.toHaveBeenCalled();
    });

    it("saves and leaves editing once named", () => {
      fileNameSpy.and.returnValue(of("a.json"));

      component.saveEditFile(file);

      expect(wiremockService.uploadFileByData).toHaveBeenCalledOnceWith('{"changed":true}', "a.json");
      expect(component.state).toBe(State.NORMAL);
    });
  });

  describe("save a new file", () => {
    beforeEach(() => {
      component.addNewFile();
      component.editorValueChange("new content");
    });

    it("keeps the new file open when the name dialog is cancelled", () => {
      fileNameSpy.and.returnValue(EMPTY);

      component.saveNewFile();

      expect(component.state).toBe(State.NEW);
      expect(component.editorContent).toBe("new content");
      expect(messageService.setMessage).not.toHaveBeenCalled();
    });
  });
});
