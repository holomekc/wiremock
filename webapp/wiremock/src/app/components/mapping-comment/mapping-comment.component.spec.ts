import { ComponentFixture, TestBed } from "@angular/core/testing";
import { of, Subject, throwError } from "rxjs";

import { MappingCommentComponent } from "./mapping-comment.component";
import { WiremockTestingModule } from "../../testing/wiremock-testing.module";
import { WiremockService } from "../../services/wiremock.service";
import { MessageService, MessageType } from "../message/message.service";
import { StubMapping } from "../../model/wiremock/stub-mapping";

describe("MappingCommentComponent", () => {
  let fixture: ComponentFixture<MappingCommentComponent>;
  let component: MappingCommentComponent;
  let saveMapping: jasmine.Spy;
  let setMessage: jasmine.Spy;

  const mapping = (id: string, comment?: string, folder?: string): StubMapping =>
    new StubMapping().deserialize(<any>{
      uuid: id,
      name: "name-" + id,
      request: { method: "GET", url: "/" + id },
      response: { status: 200 },
      metadata: { "wiremock-gui": { folder, comment } },
    });

  const textarea = (): HTMLTextAreaElement => fixture.nativeElement.querySelector("textarea");
  const saveButton = (): HTMLButtonElement => fixture.nativeElement.querySelector(".wmCommentSave");
  const revertButton = (): HTMLButtonElement => fixture.nativeElement.querySelector(".wmCommentRevert");
  const setMapping = async (value: StubMapping) => {
    fixture.componentRef.setInput("mapping", value);
    fixture.detectChanges();
    // ngModel writes the value into the textarea asynchronously
    await fixture.whenStable();
  };
  const type = async (text: string) => {
    textarea().value = text;
    textarea().dispatchEvent(new Event("input"));
    fixture.detectChanges();
    await fixture.whenStable();
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [WiremockTestingModule],
    }).compileComponents();
    saveMapping = spyOn(TestBed.inject(WiremockService), "saveMapping").and.callFake((id: string, json: string) =>
      of(new StubMapping().deserialize(JSON.parse(json)))
    );
    setMessage = spyOn(TestBed.inject(MessageService), "setMessage");
    fixture = TestBed.createComponent(MappingCommentComponent);
    component = fixture.componentInstance;
  });

  it("shows the current comment and has nothing to save", async () => {
    await setMapping(mapping("a", "hello"));

    expect(textarea().value).toBe("hello");
    expect(saveButton().disabled).toBeTrue();
  });

  it("saves the changed comment with the whole mapping", async () => {
    await setMapping(mapping("a", "old", "/f"));
    await type("new\ncomment");

    expect(saveButton().disabled).toBeFalse();
    saveButton().click();

    expect(saveMapping).toHaveBeenCalledTimes(1);
    const [id, json] = saveMapping.calls.mostRecent().args;
    const saved = JSON.parse(json);
    expect(id).toBe("a");
    expect(saved.name).toBe("name-a");
    expect(saved.request.url).toBe("/a");
    expect(saved.metadata["wiremock-gui"]).toEqual({ folder: "/f", comment: "new\ncomment" });
    expect(setMessage.calls.mostRecent().args[0].type).toBe(MessageType.INFO);
  });

  it("keeps fields the page does not know", async () => {
    await setMapping(
      new StubMapping().deserialize(<any>{ uuid: "a", request: { url: "/", basicAuth: { username: "u" } }, x: 1 })
    );
    await type("new");

    saveButton().click();

    const saved = JSON.parse(saveMapping.calls.mostRecent().args[1]);
    expect(saved.x).toBe(1);
    expect(saved.request.basicAuth).toEqual({ username: "u" });
  });

  it("does not change the shown mapping object while saving", async () => {
    const shown = mapping("a", "old");
    await setMapping(shown);
    await type("new");

    saveButton().click();

    expect(shown.getComment()).toBe("old");
  });

  it("removes the comment when cleared", async () => {
    await setMapping(mapping("a", "old"));
    await type("");

    saveButton().click();

    expect(JSON.parse(saveMapping.calls.mostRecent().args[1]).metadata).toBeUndefined();
  });

  it("shows an error and keeps the draft when saving fails", async () => {
    saveMapping.and.returnValue(throwError(() => ({ status: 422, statusText: "Unprocessable", message: "bad" })));
    await setMapping(mapping("a", "old"));
    await type("new");

    saveButton().click();
    fixture.detectChanges();

    expect(setMessage.calls.mostRecent().args[0].type).toBe(MessageType.ERROR);
    expect(component.draft).toBe("new");
    expect(saveButton().disabled).toBeFalse();
  });

  it("disables saving while a save is running", async () => {
    const pending = new Subject<StubMapping>();
    saveMapping.and.returnValue(pending);
    await setMapping(mapping("a", "old"));
    await type("new");

    saveButton().click();
    fixture.detectChanges();

    expect(saveButton().disabled).toBeTrue();
  });

  it("reverts the draft", async () => {
    await setMapping(mapping("a", "old"));
    await type("new");

    revertButton().click();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(textarea().value).toBe("old");
    expect(saveButton().disabled).toBeTrue();
  });

  it("shows the comment of another selected mapping", async () => {
    await setMapping(mapping("a", "old"));
    await type("draft for a");

    await setMapping(mapping("b", "comment of b"));

    expect(textarea().value).toBe("comment of b");
  });

  it("keeps an unsaved draft when the same mapping is reloaded", async () => {
    await setMapping(mapping("a", "old"));
    await type("my draft");

    await setMapping(mapping("a", "changed elsewhere"));

    expect(textarea().value).toBe("my draft");
  });

  it("takes over a reloaded comment when there is no draft", async () => {
    await setMapping(mapping("a", "old"));

    await setMapping(mapping("a", "saved"));

    expect(textarea().value).toBe("saved");
    expect(saveButton().disabled).toBeTrue();
  });

  it("is read only while proxying of the mapping is disabled", async () => {
    const proxy = mapping("a", "old");
    proxy.setProxy(true);
    proxy.setProxyEnabled(false);
    await setMapping(proxy);

    expect(textarea().readOnly).toBeTrue();
    expect(saveButton().disabled).toBeTrue();
  });
});
