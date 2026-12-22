import { Location } from "@angular/common";
import { ComponentFixture, fakeAsync, TestBed, tick } from "@angular/core/testing";
import { Router } from "@angular/router";
import { EMPTY, Observable, of, Subject, throwError } from "rxjs";
import { delay } from "rxjs/operators";

import { ConfirmDialogComponent } from "../../dialogs/confirm-dialog/confirm-dialog.component";
import { FileNameComponent } from "../../dialogs/file-name/file-name.component";
import { FileList } from "../../model/wiremock/file-list";
import { File as WmFile } from "../../model/wiremock/file";
import { LoginService } from "../../services/login.service";
import { UtilService } from "../../services/util.service";
import { WebSocketService } from "../../services/web-socket.service";
import { WiremockService } from "../../services/wiremock.service";
import { WiremockTestingModule } from "../../testing/wiremock-testing.module";
import { MessageService, MessageType } from "../message/message.service";
import { FilesComponent } from "./files.component";

describe("FilesComponent", () => {
  let fixture: ComponentFixture<FilesComponent>;
  let component: FilesComponent;
  let service: jasmine.SpyObj<WiremockService>;
  let messages: MessageService;
  let events: Subject<any>;
  let server: Map<string, string>;
  let confirm: jasmine.Spy;
  let askName: jasmine.Spy;

  const settle = () => {
    for (let i = 0; i < 3; i++) {
      tick(200);
      fixture.detectChanges(false);
    }
  };
  const el = <T extends HTMLElement = HTMLElement>(selector: string): T =>
    fixture.nativeElement.querySelector(selector);
  const row = (path: string) => el(`li[id="${path}"]`);
  const saveBar = () => el(".wmSaveBar");
  const type = (text: string) => {
    component.editorValueChange(text);
    settle();
  };
  const select = (path: string) => {
    row(path).click();
    settle();
  };
  const search = (text: string) => {
    const input = el<HTMLInputElement>("#wmSearchInput");
    input.value = text;
    input.dispatchEvent(new Event("input"));
    settle();
  };
  const upload = () => {
    component.uploadFile({ target: { files: [new File(["x"], "x.bin")], value: "" } } as any);
    settle();
  };
  const rename = (name: string) => {
    askName.and.returnValue(of(name));
    component.renameFile(component.file!);
    settle();
  };
  const create = (name: string, text = "mine") => {
    askName.and.returnValue(of(name));
    component.addNewFile();
    settle();
    type(text);
  };
  const save = () => {
    component.save();
    settle();
  };
  /** Makes the server of this test ignore case, like on Windows or macOS. */
  const ignoreCase = () => {
    const known = (name: string) => [...server.keys()].find(key => key.toLowerCase() === name.toLowerCase()) ?? name;
    service.getFileData.and.callFake(name => of(new Blob([server.get(known(name))!])));
    service.uploadFileByData.and.callFake((data: any, name): Observable<any> => {
      server.set(known(name), typeof data === "string" ? data : "copied");
      return of(undefined);
    });
    service.deleteFile.and.callFake((name): Observable<any> => {
      server.delete(known(name));
      return of(undefined);
    });
  };
  const start = (files: Record<string, string>) => {
    server = new Map(Object.entries(files));
    fixture = TestBed.createComponent(FilesComponent);
    component = fixture.componentInstance;
    fixture.detectChanges(false);
    settle();
  };

  beforeEach(() => {
    events = new Subject();
    service = jasmine.createSpyObj<WiremockService>("WiremockService", [
      "getAllFiles",
      "getFile",
      "getFileData",
      "downloadFile",
      "uploadFile",
      "uploadFileByData",
      "deleteFile",
    ]);
    service.getAllFiles.and.callFake(() =>
      of(new FileList([...server.keys()].map(name => new WmFile(name)))).pipe(delay(1))
    );
    service.getFile.and.callFake(name => of(server.get(name)!).pipe(delay(1)));
    service.getFileData.and.callFake(name => of(new Blob([server.get(name)!])));
    service.uploadFileByData.and.callFake((data: any, name): Observable<any> => {
      server.set(name, typeof data === "string" ? data : "copied");
      return of(undefined);
    });
    service.uploadFile.and.callFake((_file, name): Observable<any> => {
      server.set(name!, "uploaded");
      return of(undefined);
    });
    service.deleteFile.and.callFake((name): Observable<any> => {
      server.delete(name);
      return of(undefined);
    });
    service.downloadFile.and.returnValue(of(new Blob()));
    TestBed.configureTestingModule({
      imports: [WiremockTestingModule],
      providers: [
        { provide: WiremockService, useValue: service },
        { provide: WebSocketService, useValue: { observe: () => events, observeMessages: () => events } },
      ],
    });
    messages = TestBed.inject(MessageService);
    confirm = spyOn(ConfirmDialogComponent, "open").and.returnValue(EMPTY);
    askName = spyOn(FileNameComponent, "open").and.returnValue(EMPTY);
  });

  it("shows folders of a Windows server and asks for the name the server knows", fakeAsync(() => {
    start({ "sub\\dir\\one.json": '{"a":1}' });

    expect(fixture.nativeElement.textContent).toContain("sub/dir");
    expect(el("wm-detail-head").textContent).toContain("one.json");
    expect(el("wm-detail-head").textContent).toContain("Copy name");
    expect(service.getFile).toHaveBeenCalledWith("sub\\dir\\one.json");
    type("changed");
    component.save();
    expect(service.uploadFileByData).toHaveBeenCalledWith("changed", "sub\\dir\\one.json");
    settle();
  }));

  it("has a save bar only while the text differs", fakeAsync(() => {
    start({ "a.txt": "a\nb" });
    expect(saveBar()).toBeNull();

    type("a\nc");
    expect(saveBar()).not.toBeNull();
    expect(row("a.txt").textContent).toContain("Unsaved");

    type("a\nb");
    expect(saveBar()).toBeNull();
    expect(row("a.txt").textContent).not.toContain("Unsaved");
  }));

  it("saves under the same name", fakeAsync(() => {
    start({ "a.txt": "a" });
    type("b");
    component.save();
    settle();

    expect(server.get("a.txt")).toBe("b");
    expect(askName).not.toHaveBeenCalled();
    expect(saveBar()).toBeNull();
    expect(component.draft?.text).toBe("b");
  }));

  it("keeps the changes when saving fails", fakeAsync(() => {
    start({ "a.txt": "a" });
    service.uploadFileByData.and.returnValue(throwError(() => new Error("full")));
    type("b");
    component.save();
    settle();

    expect(saveBar()).not.toBeNull();
    expect(component.draft?.text).toBe("b");
    expect(messages.getSubject().value?.type).toBe(MessageType.ERROR);
  }));

  it("keeps text written while it saves", fakeAsync(() => {
    start({ "a.txt": "a" });
    const answer = new Subject<any>();
    service.uploadFileByData.and.returnValue(answer);
    type("b");
    component.save();
    type("bc");
    answer.next(undefined);
    settle();

    expect(component.draft?.text).toBe("bc");
    expect(saveBar()).not.toBeNull();
  }));

  it("discards to the text of the server", fakeAsync(() => {
    start({ "a.txt": "a" });
    type("b");
    component.discard();
    settle();

    expect(component.draft?.text).toBe("a");
    expect(saveBar()).toBeNull();
  }));

  it("keeps unsaved text through an auto refresh, even if the file is gone", fakeAsync(() => {
    start({ "a.txt": "a", "b.txt": "b" });
    type("mine");
    server.set("a.txt", "theirs");
    events.next({});
    settle();
    expect(component.draft?.text).toBe("mine");

    server.delete("a.txt");
    events.next({});
    settle();
    expect(component.draft?.text).toBe("mine");
    expect(row("a.txt")).not.toBeNull();
  }));

  it("shows the new text of the server if nothing is unsaved", fakeAsync(() => {
    start({ "a.txt": "a" });
    server.set("a.txt", "theirs");
    events.next({});
    settle();

    expect(component.draft?.text).toBe("theirs");
  }));

  it("does not replace text written while the file loads again", fakeAsync(() => {
    start({ "a.txt": "a" });
    const answer = new Subject<string>();
    service.getFile.and.returnValue(answer);
    events.next({});
    settle();
    type("mine");
    answer.next("theirs");
    settle();

    expect(component.draft?.text).toBe("mine");
  }));

  it("keeps unsaved text when another file is chosen", fakeAsync(() => {
    start({ "a.txt": "a", "b.txt": "b" });
    type("mine");
    select("b.txt");
    expect(component.draft?.text).toBe("b");
    expect(saveBar()).toBeNull();
    expect(row("a.txt").textContent).toContain("Unsaved");

    select("a.txt");
    expect(component.draft?.text).toBe("mine");
    expect(saveBar()).not.toBeNull();
  }));

  it("asks before it leaves the page with unsaved text", fakeAsync(() => {
    start({ "a.txt": "a" });
    expect(component.canLeave()).toBeTrue();
    const unload = () => {
      const event = new Event("beforeunload", { cancelable: true });
      (component as any).onBeforeUnload(event);
      return event.defaultPrevented;
    };
    expect(unload()).toBeFalse();
    type("b");
    expect(unload()).toBeTrue();

    const answers: boolean[] = [];
    (component.canLeave() as Observable<boolean>).subscribe(answer => answers.push(answer));
    confirm.and.returnValue(of(undefined));
    (component.canLeave() as Observable<boolean>).subscribe(answer => answers.push(answer));
    expect(answers).toEqual([false, true]);
    expect(confirm.calls.mostRecent().args[1].message).toContain("a.txt");
  }));

  it("creates a file under the chosen name", fakeAsync(() => {
    start({ "a.txt": "a" });
    askName.and.returnValue(of("folder/new.json"));
    component.addNewFile();
    settle();
    expect(component.file?.path).toBe("folder/new.json");
    expect(server.has("folder/new.json")).toBeFalse();
    expect(saveBar()).not.toBeNull();

    type("{}");
    // the server of this test is a Windows server
    service.uploadFileByData.and.callFake((data: any): Observable<any> => {
      server.set("folder\\new.json", data);
      return of(undefined);
    });
    component.save();
    settle();
    expect(component.file?.name).toBe("folder\\new.json");
    expect(component.draft?.text).toBe("{}");
    expect(saveBar()).toBeNull();
  }));

  it("removes a new file when it is discarded", fakeAsync(() => {
    start({ "a.txt": "a" });
    askName.and.returnValue(of("new.json"));
    component.addNewFile();
    settle();
    component.discard();
    settle();

    expect(row("new.json")).toBeNull();
    expect(component.file?.path).toBe("a.txt");
  }));

  it("does not create a file that exists", fakeAsync(() => {
    start({ "a.txt": "a" });
    askName.and.returnValue(of("a.txt"));
    component.addNewFile();
    settle();

    expect(saveBar()).toBeNull();
    expect(messages.getSubject().value?.type).toBe(MessageType.ERROR);
  }));

  it("uploads, and asks before it replaces a file", fakeAsync(() => {
    start({ "a.txt": "a", "dir/x%20y.bin": "another file" });
    upload();
    expect(askName.calls.mostRecent().args[1]).toBe("x.bin");
    expect(service.uploadFile).not.toHaveBeenCalled();

    askName.and.returnValue(of("a.txt"));
    upload();
    expect(service.uploadFile).not.toHaveBeenCalled();
    confirm.and.returnValue(of(undefined));
    upload();
    expect(service.uploadFile).toHaveBeenCalledTimes(1);

    confirm.calls.reset();
    askName.and.returnValue(of("dir/x y.bin"));
    service.uploadFile.and.callFake((): Observable<any> => {
      server.set("dir/x y.bin", "uploaded");
      return of(undefined);
    });
    upload();
    expect(confirm).not.toHaveBeenCalled();
    expect(component.file?.path).toBe("dir/x y.bin");
  }));

  it("renames without losing unsaved text", fakeAsync(() => {
    start({ "a.txt": "a" });
    type("mine");
    askName.and.returnValue(of("b.txt"));
    component.renameFile(component.file!);
    settle();

    expect([...server.keys()]).toEqual(["b.txt"]);
    expect(component.file?.path).toBe("b.txt");
    expect(component.draft?.text).toBe("mine");
    expect(saveBar()).not.toBeNull();
  }));

  it("never deletes the file if the server did not take the new name", fakeAsync(() => {
    start({ "a.txt": "a" });
    // a file system that ignores case
    service.uploadFileByData.and.returnValue(of(undefined) as any);
    askName.and.returnValue(of("A.txt"));
    component.renameFile(component.file!);
    settle();

    expect(service.deleteFile).not.toHaveBeenCalled();
    expect(messages.getSubject().value?.type).toBe(MessageType.ERROR);
  }));

  it("deletes only after the user confirmed", fakeAsync(() => {
    start({ "dir\\a.txt": "a" });
    component.deleteFile(component.file!);
    expect(confirm.calls.mostRecent().args[1].message).toContain("dir/a.txt");
    expect(service.deleteFile).not.toHaveBeenCalled();

    confirm.and.returnValue(of(undefined));
    component.deleteFile(component.file!);
    settle();
    expect(service.deleteFile).toHaveBeenCalledOnceWith("dir\\a.txt");
  }));

  it("copies the name as JSON that works on every system", fakeAsync(() => {
    start({ "dir\\a.txt": "a" });
    const copy = spyOn(UtilService, "copyToClipboard").and.returnValue(true);
    component.copyBodyFileName(component.file!);

    expect(copy).toHaveBeenCalledOnceWith('"bodyFileName": "dir/a.txt"');
  }));

  it("does not let read-only users write", fakeAsync(() => {
    spyOn(TestBed.inject(LoginService), "isReadOnly").and.returnValue(true);
    start({ "a.txt": "a" });

    expect(component.readOnly).toBeTrue();
    expect(fixture.nativeElement.querySelectorAll("[wmWriteAction]").length).toBeGreaterThan(0);
    expect(fixture.nativeElement.querySelectorAll("[wmWriteAction]:not(:disabled)").length).toBe(0);
  }));

  it("shows the file that Back leads to", fakeAsync(() => {
    TestBed.inject(Router).setUpLocationChangeListener();
    start({ "a.txt": "a", "b.txt": "b" });
    select("b.txt");

    TestBed.inject(Location).back();
    settle();
    expect(component.file?.path).toBe("a.txt");
    expect(component.draft?.text).toBe("a");

    select("b.txt");
    expect(component.draft?.text).toBe("b");
  }));

  describe("asks before it replaces a file", () => {
    it("whose name differs only in case", fakeAsync(() => {
      start({ "a.txt": "a", "b.txt": "b" });
      ignoreCase();

      rename("B.txt");
      expect(confirm.calls.mostRecent().args[1].message).toContain('"b.txt"');
      askName.and.returnValue(of("B.txt"));
      upload();
      expect(confirm).toHaveBeenCalledTimes(2);
      create("B.txt");
      save();
      expect(confirm).toHaveBeenCalledTimes(3);

      expect(service.uploadFile).not.toHaveBeenCalled();
      expect(service.uploadFileByData).not.toHaveBeenCalled();
      expect(component.draft?.text).toBe("mine");
    }));

    it("that another client added", fakeAsync(() => {
      start({ "a.txt": "a" });
      server.set("b.txt", "theirs");
      rename("b.txt");
      askName.and.returnValue(of("b.txt"));
      upload();
      expect(confirm).toHaveBeenCalledTimes(2);

      create("c.txt");
      server.set("c.txt", "theirs");
      save();
      expect(confirm).toHaveBeenCalledTimes(3);
      expect([...server.values()]).toEqual(["a", "theirs", "theirs"]);

      confirm.and.returnValue(of(undefined));
      save();
      expect(server.get("c.txt")).toBe("mine");
      expect(saveBar()).toBeNull();
    }));

    it("under a name written in another way", fakeAsync(() => {
      start({ "a.txt": "a", "dir/b.txt": "b" });
      rename("./dir//b.txt");
      expect(confirm).toHaveBeenCalledTimes(1);

      askName.and.returnValue(of("dir\\x\\..\\b.txt"));
      upload();
      expect(confirm).toHaveBeenCalledTimes(2);

      create("dir//b.txt");
      expect(messages.getSubject().value?.type).toBe(MessageType.ERROR);
      expect([...server.values()]).toEqual(["a", "b"]);
    }));

    it("but not again while the user is asked", fakeAsync(() => {
      start({ "a.txt": "a" });
      create("c.txt");
      server.set("c.txt", "theirs");
      confirm.and.returnValue(new Subject());
      save();
      save();

      expect(confirm).toHaveBeenCalledTimes(1);
    }));
  });

  it("does not ask about the file it just created", fakeAsync(() => {
    start({ "a.txt": "a" });
    create("c.txt");
    const answer = new Subject<any>();
    service.uploadFileByData.and.returnValue(answer);
    save();
    type("mine too");
    server.set("c.txt", "mine");
    service.getAllFiles.and.returnValue(new Subject());
    answer.next(undefined);
    answer.complete();
    save();

    expect(confirm).not.toHaveBeenCalled();
    expect(service.uploadFileByData.calls.mostRecent().args).toEqual(["mine too", "c.txt"]);
  }));

  it("does not write when the files can not be checked", fakeAsync(() => {
    start({ "a.txt": "a" });
    create("c.txt");
    service.getAllFiles.and.returnValue(throwError(() => new Error("offline")));
    save();

    expect(service.uploadFileByData).not.toHaveBeenCalled();
    expect(messages.getSubject().value?.type).toBe(MessageType.ERROR);
    expect(saveBar()).not.toBeNull();
  }));

  it("selects the replaced file on a system that ignores case", fakeAsync(() => {
    start({ "a.txt": "a", "b.txt": "b" });
    ignoreCase();
    confirm.and.returnValue(of(undefined));

    rename("B.txt");
    expect([...server]).toEqual([["b.txt", "copied"]]);
    expect(component.file?.path).toBe("b.txt");

    server.set("a.txt", "a");
    create("B.txt");
    save();
    expect(server.get("b.txt")).toBe("mine");
    expect(component.file?.path).toBe("b.txt");
  }));

  it("keeps the only copy when just the case of its name changes", fakeAsync(() => {
    start({ "a.txt": "a" });
    ignoreCase();
    rename("A.txt");
    expect(confirm).not.toHaveBeenCalled();
    expect(server.size).toBe(1);

    // another client renamed it in the meantime
    server = new Map([["A.txt", "a"]]);
    confirm.and.returnValue(of(undefined));
    rename("A.txt");
    expect(server.size).toBe(1);
  }));

  it("changes the case of a name on a system that knows it", fakeAsync(() => {
    start({ "a.txt": "a" });
    rename("A.txt");

    expect(confirm).not.toHaveBeenCalled();
    expect([...server.keys()]).toEqual(["A.txt"]);
    expect(component.file?.path).toBe("A.txt");
  }));

  it("does not rename a new file to one that exists", fakeAsync(() => {
    start({ "a.txt": "a" });
    create("c.txt");
    rename("a.txt");
    expect(messages.getSubject().value?.type).toBe(MessageType.ERROR);
    expect(component.file?.path).toBe("c.txt");

    rename("d.txt");
    expect(component.file?.path).toBe("d.txt");
    expect(component.draft?.text).toBe("mine");
    expect([...server.keys()]).toEqual(["a.txt"]);
  }));

  it("does not lose a new file to one that gets its name", fakeAsync(() => {
    start({ "a.txt": "a" });
    create("c.txt");
    select("a.txt");
    rename("c.txt");
    askName.and.returnValue(of("c.txt"));
    upload();

    expect([...server.keys()]).toEqual(["a.txt"]);
    select("c.txt");
    expect(component.draft?.text).toBe("mine");
  }));

  describe("with a search", () => {
    beforeEach(fakeAsync(() => {
      start({ "a.txt": "a", "b.txt": "b" });
      search("a.txt");
      expect(row("b.txt")).toBeNull();
    }));

    const expectShown = (path: string) => {
      expect(component.file?.path).toBe(path);
      expect(row(path)).not.toBeNull();
      expect(el<HTMLInputElement>("#wmSearchInput").value).toBe("");
      expect(row("b.txt")).not.toBeNull();
    };

    it("shows a new file outside of it", fakeAsync(() => {
      create("new.json");
      expectShown("new.json");
      expect(component.draft?.isNew).toBeTrue();
      save();
      expectShown("new.json");
      expect(server.get("a.txt")).toBe("a");
    }));

    it("shows an uploaded file outside of it", fakeAsync(() => {
      askName.and.returnValue(of("new.json"));
      upload();
      expectShown("new.json");
    }));

    it("shows a renamed file outside of it", fakeAsync(() => {
      rename("new.json");
      expectShown("new.json");
    }));

    it("shows a renamed file with changes outside of it", fakeAsync(() => {
      type("mine");
      rename("new.json");
      expectShown("new.json");
      expect(component.draft?.text).toBe("mine");
    }));

    it("keeps the search for a file in it", fakeAsync(() => {
      create("aa.txt");
      expect(component.file?.path).toBe("aa.txt");
      expect(row("b.txt")).toBeNull();
    }));
  });
});
