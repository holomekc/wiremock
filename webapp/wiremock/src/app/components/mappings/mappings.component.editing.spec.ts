import { ComponentFixture, TestBed } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { asyncScheduler, EMPTY, of, scheduled, Subject, throwError } from "rxjs";
import { ConfirmDialogComponent } from "../../dialogs/confirm-dialog/confirm-dialog.component";
import { FileNameComponent } from "../../dialogs/file-name/file-name.component";
import { ImportMappingsComponent } from "../../dialogs/import-mappings/import-mappings.component";
import { StubJson } from "../../model/stub-form/json-tree";
import { StubMapping } from "../../model/wiremock/stub-mapping";
import { LoginService } from "../../services/login.service";
import { MonacoLoaderService } from "../../services/monaco/monaco-loader.service";
import { WebSocketMessage, WebSocketService } from "../../services/web-socket.service";
import { WiremockService } from "../../services/wiremock.service";
import { FakeMonaco } from "../../testing/fake-monaco";
import { UtilService } from "../../services/util.service";
import { WiremockTestingModule } from "../../testing/wiremock-testing.module";
import { PaneService } from "../../ui/pane.service";
import { Message, MessageService, MessageType } from "../message/message.service";
import { MappingsComponent } from "./mappings.component";

describe("MappingsComponent editing", () => {
  let fixture: ComponentFixture<MappingsComponent>;
  let router: Router;
  let server: StubJson[];
  let proxies: Record<string, string>;
  let messages: Subject<WebSocketMessage>;
  let wiremock: WiremockService;
  let confirm: jasmine.Spy;
  let shown: Message[];
  let fake: FakeMonaco;
  let readOnly: boolean;

  const raw = (id: string, more: StubJson = {}): StubJson => ({
    id,
    uuid: id,
    name: id.toUpperCase(),
    request: { method: "GET", url: "/" + id, unknown: id },
    response: { status: 200 },
    ...more,
  });
  const el = <T extends HTMLElement = HTMLElement>(selector: string): T =>
    fixture.nativeElement.querySelector(selector) as T;
  const all = <T extends HTMLElement = HTMLElement>(selector: string): T[] =>
    Array.from(fixture.nativeElement.querySelectorAll(selector) as NodeListOf<T>);
  const settle = async () => {
    fixture.changeDetectorRef.markForCheck();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.changeDetectorRef.markForCheck();
    fixture.detectChanges();
  };
  const click = async (target: string | HTMLElement) => {
    (typeof target === "string" ? el(target) : target).click();
    await settle();
  };
  const type = async (target: string | HTMLElement, text: string) => {
    const field = (typeof target === "string" ? el(target) : target) as HTMLTextAreaElement;
    field.focus();
    field.value = text;
    field.dispatchEvent(new Event("input", { bubbles: true }));
    await settle();
    return field;
  };
  const choose = async (selector: string, value: string) => {
    const select = el<HTMLSelectElement>(selector);
    select.value = value;
    select.dispatchEvent(new Event("change"));
    await settle();
  };
  const add = async (section: string, label: string) => {
    const menu = el(`[data-add="${section}"]`).parentElement!;
    const items = Array.from(menu.querySelectorAll<HTMLElement>(".dropdown-item"));
    items.find(item => item.textContent?.trim() === label)!.click();
    await settle();
  };
  const viewButton = (label: string) => all("wm-seg button").find(button => button.textContent?.trim() === label);
  const view = (label: string) => click(viewButton(label)!);
  const ctrlS = async () => {
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "s", ctrlKey: true, cancelable: true }));
    await settle();
  };
  const rows = () => all("li.wmListItem");
  const name = () => el<HTMLTextAreaElement>("#wmMappingName")?.value;
  const saveBar = () => el(".wmSaveBar");
  const saveButton = () => el<HTMLButtonElement>(".wmSaveBar .btn-primary");
  const discardButton = () => el(".wmSaveBar .btn-secondary");
  const saved = () => JSON.parse((wiremock.saveMapping as jasmine.Spy).calls.mostRecent().args[1]);
  const savedNew = () => JSON.parse((wiremock.saveNewMapping as jasmine.Spy).calls.mostRecent().args[0]);
  const store = (json: string, id?: string) => {
    const stub = JSON.parse(json);
    stub.id = stub.uuid = id ?? stub.id ?? "new-id";
    const index = server.findIndex(current => current["id"] === stub.id);
    if (index < 0) {
      server.unshift(stub);
    } else {
      server[index] = stub;
    }
    return of(new StubMapping().deserialize(JSON.parse(JSON.stringify(stub))));
  };
  const refresh = async () => {
    messages.next({ type: "mappings" });
    await new Promise(resolve => setTimeout(resolve, 130));
    await settle();
  };
  const create = async (url = "/mappings") => {
    await router.navigateByUrl(url);
    fixture = TestBed.createComponent(MappingsComponent);
    document.body.appendChild(fixture.nativeElement);
    await settle();
  };

  beforeEach(async () => {
    server = [raw("a"), raw("b"), raw("c")];
    proxies = {};
    messages = new Subject();
    shown = [];
    fake = new FakeMonaco();
    readOnly = false;
    await TestBed.configureTestingModule({
      imports: [WiremockTestingModule],
      providers: [
        provideRouter([{ path: "**", children: [] }]),
        { provide: WebSocketService, useValue: { observe: () => EMPTY, observeMessages: () => messages } },
        { provide: MonacoLoaderService, useValue: { load: () => Promise.resolve(fake.monacoApi) } },
      ],
    }).compileComponents();
    router = TestBed.inject(Router);
    wiremock = TestBed.inject(WiremockService);
    spyOn(TestBed.inject(LoginService), "isReadOnly").and.callFake(() => readOnly);
    spyOn(TestBed.inject(MessageService), "setMessage").and.callFake((message: any) => shown.push(message));
    spyOn(wiremock, "getProxyConfig").and.callFake(() => of({ proxyConfig: proxies } as any));
    // like in the browser the list arrives after the page is shown
    spyOn(wiremock, "getMappings").and.callFake(() =>
      scheduled([{ mappings: JSON.parse(JSON.stringify(server)) } as any], asyncScheduler)
    );
    spyOn(wiremock, "saveMapping").and.callFake((id: string, json: string) => store(json, id));
    spyOn(wiremock, "saveNewMapping").and.callFake((json: string) => store(json));
    spyOn(wiremock, "deleteMapping").and.returnValue(of({} as any));
    spyOn(wiremock, "enableProxy").and.returnValue(of({}));
    spyOn(wiremock, "disableProxy").and.returnValue(of({}));
    confirm = spyOn(ConfirmDialogComponent, "open").and.returnValue(EMPTY);
  });

  afterEach(() => {
    fixture?.nativeElement.remove();
    fixture?.destroy();
  });

  describe("reading and saving", () => {
    it("shows the mapping and no save bar", async () => {
      await create("/mappings?active=b");

      expect(name()).toBe("B");
      expect(el<HTMLTextAreaElement>("#wmMappingUrl").value).toBe("/b");
      expect(el<HTMLSelectElement>("#wmMappingUrlType").value).toBe("url");
      expect(saveBar()).toBeNull();
    });

    it("saves by Ctrl+S with the fields the form does not know", async () => {
      await create();
      await type("#wmMappingName", "new");
      expect(saveBar()).not.toBeNull();

      await ctrlS();

      expect(saved()).toEqual({ ...raw("a"), name: "new" });
      expect(saveBar()).toBeNull();
      expect(rows()[0].textContent).toContain("new");
      expect(shown[0].type).toBe(MessageType.INFO);
    });

    it("has no save bar any more when the text is as before", async () => {
      await create();

      await type("#wmMappingName", "x");
      await type("#wmMappingName", "A");

      expect(saveBar()).toBeNull();
    });

    it("keeps the draft when the server refuses it", async () => {
      await create();
      (wiremock.saveMapping as jasmine.Spy).and.returnValue(
        throwError(() => ({ status: 422, error: { errors: [{ title: "Bad", detail: "no way" }] } }))
      );
      await type("#wmMappingName", "new");

      await click(saveButton());

      expect(shown[0].type).toBe(MessageType.ERROR);
      expect(shown[0].message).toContain("no way");
      expect(name()).toBe("new");
      expect(saveBar()).not.toBeNull();
    });

    it("keeps what is typed while saving", async () => {
      await create();
      const answer = new Subject<StubMapping>();
      (wiremock.saveMapping as jasmine.Spy).and.returnValue(answer);
      await type("#wmMappingName", "one");
      await click(saveButton());
      await type("#wmMappingName", "two");

      answer.next(new StubMapping().deserialize({ ...raw("a"), name: "one" } as any));
      answer.complete();
      await settle();

      expect(name()).toBe("two");
      expect(saveBar()).not.toBeNull();
    });

    it("shows fields without a row in one line that opens the JSON", async () => {
      server = [raw("a", { postServeActions: [{ name: "x" }] })];
      await create();
      expect(el('[data-more="request"]').textContent?.trim()).toBe("unknown");
      expect(el('[data-more="response"]')).toBeNull();
      expect(el('[data-more="settings"]').textContent?.trim()).toBe("postServeActions");

      await click('[data-more="request"]');

      expect(JSON.parse(fake.editor.getValue())).toEqual(server[0]);
    });
  });

  describe("form and JSON", () => {
    it("are two views of one draft", async () => {
      await create();
      await type("#wmMappingUrl", "/x");
      await view("JSON");
      expect(JSON.parse(fake.editor.getValue()).request.url).toBe("/x");

      fake.editor.type(JSON.stringify({ ...raw("a"), name: "from json" }));
      await settle();
      expect(name()).toBe("from json");
      await view("Form");

      expect(el("wm-mapping-form")).not.toBeNull();
      await click(saveButton());
      expect(saved().name).toBe("from json");
    });

    it("keep invalid JSON and block saving", async () => {
      await create();
      await view("JSON");

      fake.editor.type("{ oops");
      await settle();
      await view("Form");

      expect(el("wm-mapping-form")).toBeNull();
      expect(el('wm-seg button[aria-pressed="true"]').textContent?.trim()).toBe("JSON");
      expect(fake.editor.getValue()).toBe("{ oops");
      expect(saveBar().textContent).toContain("Invalid JSON");
      expect(saveButton().disabled).toBeTrue();
    });
  });

  describe("rows", () => {
    it("adds a row with the focus and blocks saving until it has a name", async () => {
      await create();
      await add("request", "Header");

      const field = el('[data-row="header-0"] textarea');
      expect(document.activeElement).toBe(field);
      expect(saveButton().disabled).toBeTrue();

      await type(field, "X-Id");
      expect(el('[data-row="header-0"] textarea')).toBe(field);
      expect(document.activeElement).toBe(field);
      expect(saveButton().disabled).toBeFalse();
    });

    it("keeps the text of a taken name", async () => {
      server = [raw("a", { response: { headers: { A: "1", B: "2" } } })];
      await create();

      await type('[data-row="headers-1"] textarea', "A");

      expect(el<HTMLTextAreaElement>('[data-row="headers-1"] textarea').value).toBe("A");
      expect(saveBar().textContent).toContain("Header exists twice: A");
      expect(saveButton().disabled).toBeTrue();
    });

    it("moves the focus to the next row after removing one, then to Add", async () => {
      server = [raw("a", { response: { headers: { A: "1", B: "2" } } })];
      await create();

      await click('[data-row="headers-0"] .wmRemove');
      expect(document.activeElement).toBe(el('[data-row="headers-1"] .wmRemove'));

      await click('[data-row="headers-1"] .wmRemove');
      expect(document.activeElement).toBe(el('[data-add="response"]'));
    });

    it("keeps the focused field after saving", async () => {
      server = [raw("a", { response: { headers: { A: "1" } } })];
      await create();
      const field = await type('[data-row="headers-0"] textarea', "B");

      await ctrlS();

      expect(saveBar()).toBeNull();
      expect(document.activeElement).toBe(field);
    });

    it("sets every option of the menus", async () => {
      server = [raw("a")];
      await create();

      for (const label of ["Delay", "Templating", "Proxy", "Webhook", "Remove prefix"]) {
        await add("response", label);
      }
      await add("settings", "Priority");
      const priority = el<HTMLInputElement>('[data-row="priority"] input, [data-row="priority"] textarea');
      expect(document.activeElement).toBe(priority);
      expect(getSelection()?.toString()).withContext("typing replaces the default").toBe(priority.value);
      for (const label of ["Scenario", "Comment"]) {
        await add("settings", label);
      }
      await type('[data-row="scenarioName"] textarea', "s");
      await type('[data-row="newScenarioState"] textarea', "done");
      await type('[data-row="folder"] textarea', "/f");
      await type('[data-row="comment"] textarea', "note");
      await click("#wmPersistent");
      expect(el("#wmOpenScenario").getAttribute("href")).toBe("/state?active=s");
      await click(saveButton());

      const stub = saved();
      expect(stub.response).toEqual({
        status: 200,
        fixedDelayMilliseconds: 1000,
        transformers: ["response-template"],
        proxyBaseUrl: "https://",
        proxyUrlPrefixToRemove: "/",
      });
      expect(stub.serveEventListeners[0].name).toBe("webhook");
      expect([stub.priority, stub.persistent, stub.scenarioName, stub.newScenarioState]).toEqual([
        5,
        true,
        "s",
        "done",
      ]);
      expect("requiredScenarioState" in stub).toBeFalse();
      expect(stub.metadata).toEqual({ "wiremock-gui": { folder: "/f", comment: "note" } });
    });

    it("edits the body without changing its text", async () => {
      server = [raw("a", { response: { body: '{"a":1}' } })];
      await create();
      expect(fake.editor.getValue()).toBe('{"a":1}');

      await choose('[data-row="body"] select', "jsonBody");
      fake.editor.type("{ bad");
      await settle();
      expect(saveBar().textContent).toContain("Body: invalid JSON");

      fake.editor.type('{"a":2}');
      await settle();
      await click(saveButton());
      expect(saved().response).toEqual({ jsonBody: { a: 2 } });
    });
  });

  describe("unsaved changes", () => {
    it("survive an update from the server", async () => {
      await create();
      await type("#wmMappingName", "mine");
      server[0] = raw("a", { name: "theirs" });

      await refresh();

      expect(name()).toBe("mine");
      expect(saveBar()).not.toBeNull();
    });

    it("discarded show the newest state of the same mapping", async () => {
      await create("/mappings?active=b");
      await type("#wmMappingName", "mine");
      server[1] = raw("b", { name: "theirs" });
      await refresh();

      await click(discardButton());

      expect(name()).toBe("theirs");
      expect(router.url).toContain("active=b");
    });

    it("stay when the mapping is removed, and discard shows no other one", async () => {
      await create("/mappings?active=b");
      await type("#wmMappingName", "mine");
      server.splice(1, 1);
      await refresh();
      expect(name()).toBe("mine");

      await click(discardButton());

      expect(name()).toBeUndefined();
      expect(el("#wmMappingUrl")).toBeNull();
    });

    it("of a removed mapping are saved as a new one with the same id", async () => {
      await create("/mappings?active=b");
      await type("#wmMappingName", "mine");
      server.splice(1, 1);
      await refresh();

      await click(saveButton());

      expect(wiremock.saveMapping).not.toHaveBeenCalled();
      expect(savedNew().id).toBe("b");
      expect(saveBar()).toBeNull();
    });

    it("ask before another mapping is shown", async () => {
      await create();
      // like a real dialog it answers later
      confirm.and.returnValue(scheduled([], asyncScheduler));
      await type("#wmMappingName", "mine");

      await click(rows()[1]);
      expect(confirm.calls.mostRecent().args[1]).toEqual(
        jasmine.objectContaining({ confirmLabel: "Discard", cancelLabel: "Keep editing" })
      );
      expect(name()).toBe("mine");

      confirm.and.returnValue(scheduled([undefined], asyncScheduler));
      await click(rows()[1]);
      expect(name()).toBe("B");
      expect(saveBar()).toBeNull();
    });

    it("ask before the browser leaves", async () => {
      await create();
      // called directly, Karma takes a real event for a page reload
      const prevented = () => {
        const event = new Event("beforeunload", { cancelable: true });
        fixture.componentInstance.onBeforeUnload(event);
        return event.defaultPrevented;
      };
      expect(prevented()).toBeFalse();

      await type("#wmMappingName", "mine");

      expect(prevented()).toBeTrue();
    });

    it("ask when a phone goes back to the list", async () => {
      await create();
      const pane = TestBed.inject(PaneService);
      spyOn(pane, "isPhone").and.returnValue(true);
      pane.openDetail();
      await type("#wmMappingName", "mine");

      pane.closeDetail();
      await settle();
      expect(confirm).toHaveBeenCalledTimes(1);
      expect(pane.detailOpen()).toBeTrue();
      expect(name()).toBe("mine");

      confirm.and.returnValue(of(undefined));
      pane.closeDetail();
      await settle();
      expect(pane.detailOpen()).toBeFalse();
      expect(name()).toBe("A");
    });

    it("are needed to hold back an update", async () => {
      await create();
      server[0] = raw("a", { name: "theirs" });

      await refresh();

      expect(name()).toBe("theirs");
    });
  });

  describe("new and duplicate", () => {
    it("creates a mapping and selects it", async () => {
      await create();
      await click("#wmNewMapping");
      expect(name()).toBe("");
      expect(document.activeElement).toBe(el("#wmMappingName"));
      expect(saveBar()).toBeNull();
      expect(router.url).not.toContain("active");

      await type("#wmMappingName", "fresh");
      await refresh();
      expect(name()).toBe("fresh");
      await click(saveButton());

      expect(name()).toBe("fresh");
      expect(savedNew().persistent).toBeTrue();
      expect(rows().length).toBe(4);
      expect(router.url).toContain("active=new-id");
      expect(viewButton("Test")).toBeDefined();
    });

    it("goes back to the mapping before when discarded", async () => {
      await create("/mappings?active=b");
      await click("#wmNewMapping");
      await type("#wmMappingName", "fresh");

      await click(discardButton());

      expect(name()).toBe("B");
    });

    it("duplicates without the id and is unsaved from the start", async () => {
      await create("/mappings?active=b");
      await click("#wmDuplicate");
      expect(name()).toBe("B (copy)");

      await click(saveButton());

      const { id, uuid, ...copied } = raw("b", { name: "B (copy)" });
      expect(savedNew()).toEqual(copied);
      expect(saveBar()).toBeNull();
    });
  });

  it("removes only once confirmed and shows another mapping", async () => {
    await create();
    await click("#wmRemoveMapping");
    expect(confirm.calls.mostRecent().args[1].message).toContain('"A"');
    expect(wiremock.deleteMapping).not.toHaveBeenCalled();

    confirm.and.returnValue(of(undefined));
    await click("#wmRemoveMapping");

    expect(wiremock.deleteMapping).toHaveBeenCalledOnceWith("a");
    expect(rows().length).toBe(2);
    expect(name()).toBe("B");
  });

  describe("proxy", () => {
    it("shows the URL of a switched off proxy and keeps it off when saving", async () => {
      proxies = { a: "http://proxied" };
      await create();
      expect(el<HTMLTextAreaElement>('[data-row="proxyBaseUrl"] textarea').value).toBe("http://proxied");
      expect(el("#wmProxySwitch").getAttribute("aria-checked")).toBe("false");
      expect(saveBar()).toBeNull();

      await type("#wmMappingName", "new");
      await click(saveButton());

      expect(saved().response.proxyBaseUrl).toBe("http://proxied");
      expect(wiremock.disableProxy).toHaveBeenCalledOnceWith("a");
      expect(el("#wmProxySwitch").getAttribute("aria-checked")).toBe("false");
      expect(saveBar()).toBeNull();
    });

    it("only switches when nothing else changed", async () => {
      proxies = { a: "http://proxied" };
      await create();
      await click("#wmProxySwitch");

      await click(saveButton());

      expect(wiremock.enableProxy).toHaveBeenCalledOnceWith("a");
      expect(wiremock.saveMapping).not.toHaveBeenCalled();
      expect(saveBar()).toBeNull();
    });

    it("switched in the list meanwhile stays like that when unsaved text is saved", async () => {
      server = [raw("a", { response: { proxyBaseUrl: "http://p" } })];
      await create();
      await type("#wmMappingName", "mine");
      proxies = { a: "http://p" };
      server = [raw("a", { response: {} })];
      await refresh();
      expect(name()).toBe("mine");
      expect(el("#wmProxySwitch").getAttribute("aria-checked")).toBe("false");

      await click(saveButton());

      expect(wiremock.disableProxy).toHaveBeenCalledOnceWith("a");
    });

    describe("switched in the list without a refresh", () => {
      const listSwitch = (id: string) => el(`li[id="${id}"] [role=switch]`);
      const formSwitch = () => el("#wmProxySwitch").getAttribute("aria-checked");
      const proxied = { response: { proxyBaseUrl: "http://p" } };

      for (const view of ["tree", "list"]) {
        it(`stays off when the open mapping is saved, ${view}`, async () => {
          server = [raw("a", proxied)];
          await create();
          if (view === "list") {
            await click("#wmShowFolders");
          }

          await click(listSwitch("a"));
          expect(formSwitch()).toBe("false");
          expect(saveBar()).toBeNull();

          (wiremock.disableProxy as jasmine.Spy).calls.reset();
          await type("#wmMappingName", "new");
          await click(saveButton());
          expect(saved().response.proxyBaseUrl).toBe("http://p");
          expect(wiremock.disableProxy).toHaveBeenCalledOnceWith("a");
          expect(formSwitch()).toBe("false");
        });
      }

      it("keeps unsaved text", async () => {
        server = [raw("a", proxied)];
        await create();
        await type("#wmMappingName", "mine");

        await click(listSwitch("a"));

        expect(name()).toBe("mine");
        expect(formSwitch()).toBe("false");
      });

      it("is known when the mapping is opened later", async () => {
        server = [raw("a"), raw("b", proxied)];
        await create();

        await click(listSwitch("b"));
        await click(rows()[1]);

        expect(name()).toBe("B");
        expect(formSwitch()).toBe("false");
      });

      it("keeps the URL when it is switched on", async () => {
        proxies = { b: "http://p" };
        server = [raw("a"), raw("b")];
        await create();

        await click(listSwitch("b"));
        await click(rows()[1]);
        expect(formSwitch()).toBe("true");
        await type("#wmMappingName", "new");
        await click(saveButton());

        expect(saved().response.proxyBaseUrl).toBe("http://p");
        expect(wiremock.disableProxy).not.toHaveBeenCalled();
      });

      it("changes nothing when the server refuses it", async () => {
        server = [raw("a", proxied)];
        (wiremock.disableProxy as jasmine.Spy).and.returnValue(throwError(() => ({ status: 500 })));
        await create();

        await click(listSwitch("a"));

        expect(formSwitch()).toBe("true");
        expect(listSwitch("a").getAttribute("aria-checked")).toBe("true");
        expect(shown[0].type).toBe(MessageType.ERROR);
      });
    });

    it("hides the own answer while it is on", async () => {
      server = [raw("a", { response: { status: 200, body: "x", proxyBaseUrl: "http://p", headers: { H: "1" } } })];
      await create();

      expect(el('[data-row="status"]')).toBeNull();
      expect(el('[data-row="body"]')).toBeNull();
      expect(el('[data-row="headers-0"]')).not.toBeNull();
    });
  });

  describe("body file", () => {
    beforeEach(() => (server = [raw("a", { response: { bodyFileName: "a.json" } })]));

    const upload = async (file: string) => {
      const input = el<HTMLInputElement>('[data-row="bodyFileName"] input[type=file]');
      const files = new DataTransfer();
      files.items.add(new File(["x"], file));
      input.files = files.files;
      input.dispatchEvent(new Event("change"));
      await settle();
    };

    it("opens the files page", async () => {
      await create();

      expect(el('[data-row="bodyFileName"] a').getAttribute("href")).toBe("/files?active=a.json");
    });

    it("is uploaded under the chosen name and set in the draft", async () => {
      const uploadFile = spyOn(wiremock, "uploadFile").and.returnValue(of(undefined));
      const dialog = spyOn(FileNameComponent, "open").and.returnValue(EMPTY);
      await create();

      await upload("body.json");
      expect(uploadFile).not.toHaveBeenCalled();
      expect(shown).toEqual([]);

      dialog.and.returnValue(of("folder/other.json"));
      await upload("body.json");
      expect(uploadFile).toHaveBeenCalledOnceWith(jasmine.any(File), "folder/other.json");
      expect(el<HTMLTextAreaElement>('[data-row="bodyFileName"] textarea').value).toBe("folder/other.json");
      expect(saveBar()).not.toBeNull();
    });

    it("is deleted only once confirmed", async () => {
      const deleteFile = spyOn(wiremock, "deleteFile").and.returnValue(of(undefined));
      await create();
      const button = () => el('[data-row="bodyFileName"] button[title="Delete file"]');

      await click(button());
      expect(confirm.calls.mostRecent().args[1].message).toContain("a.json");
      expect(deleteFile).not.toHaveBeenCalled();

      confirm.and.returnValue(of(undefined));
      await click(button());
      expect(deleteFile).toHaveBeenCalledOnceWith("a.json");
      expect(el('[data-row="bodyFileName"]')).toBeNull();
    });
  });

  describe("dropped file", () => {
    const drop = () => {
      const files = new DataTransfer();
      files.items.add(new File(['{"mappings":[]}'], "dropped.json"));
      const event = new DragEvent("drop", { dataTransfer: files, cancelable: true });
      fixture.nativeElement.dispatchEvent(event);
      return event.defaultPrevented;
    };

    beforeEach(() => spyOn(ImportMappingsComponent, "open").and.returnValue(EMPTY));

    it("is imported", async () => {
      await create();

      expect(drop()).toBeTrue();
    });

    it("is ignored with unsaved changes or without the right to write", async () => {
      await create();
      await type("#wmMappingName", "x");
      expect(drop()).toBeFalse();

      await type("#wmMappingName", "A");
      readOnly = true;
      expect(drop()).toBeFalse();
    });
  });

  describe("testing", () => {
    const testUrl = () => el<HTMLTextAreaElement>("#wmTestUrl");
    const testShown = () => !!el("wm-mapping-test") && !el("wm-mapping-test").hidden;

    it("shows the test instead of the form and keeps its request while the mapping is edited", async () => {
      await create("/mappings?active=b");
      await view("Test");
      expect(testShown()).toBeTrue();
      expect(el("#wmMappingUrl")).toBeNull();
      await type(testUrl(), "/b?x=1");

      await view("Form");
      expect(testShown()).toBeFalse();
      await type("#wmMappingName", "new");
      await click(saveButton());
      await view("Test");

      expect(testUrl().value).toBe("/b?x=1");
    });

    it("starts with the form again for another mapping", async () => {
      await create("/mappings?active=b");
      await view("Test");

      await click(rows()[0]);

      expect(el("wm-mapping-test")).toBeNull();
      expect(el("#wmMappingUrl")).not.toBeNull();
    });

    it("is not there for a mapping the server does not have yet", async () => {
      await create();
      await click("#wmNewMapping");

      expect(viewButton("Test")).toBeUndefined();
    });
  });

  it("copies the ID", async () => {
    const copy = spyOn(UtilService, "copyToClipboard").and.returnValue(true);
    await create("/mappings?active=b");

    await click("#wmCopyId");

    expect(copy).toHaveBeenCalledOnceWith("b");
  });

  it("can only be read without the right to write", async () => {
    readOnly = true;
    server = [raw("a", { response: { headers: { A: "1" }, body: "x", bodyFileName: "f" }, scenarioName: "s" })];
    await create();

    expect(all<HTMLTextAreaElement>("textarea.wmField").every(field => field.readOnly)).toBeTrue();
    expect(all<HTMLSelectElement>("select.wmField").every(field => field.disabled)).toBeTrue();
    expect(all(".wmRemove, [data-add]")).toEqual([]);
    expect(viewButton("Test")).toBeDefined();
    expect(fake.editor.options["readOnly"]).toBeTrue();
  });
});
