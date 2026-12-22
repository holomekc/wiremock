import { Component, signal } from "@angular/core";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { FormsModule } from "@angular/forms";
import { FaIconLibrary } from "@fortawesome/angular-fontawesome";
import { fas } from "@fortawesome/free-solid-svg-icons";
import { provideHttpClient } from "@angular/common/http";
import { provideHttpClientTesting } from "@angular/common/http/testing";
import { provideRouter } from "@angular/router";
import { UI } from "./index";
import { PaneService } from "./pane.service";
import { LoginService } from "../services/login.service";

const LONG = "x".repeat(201);

@Component({
  selector: "wm-ui-host",
  imports: [FormsModule, ...UI],
  template: `
    <wm-band heading="Response"><b>201</b><button wmActions>Add</button></wm-band>
    <wm-fact label="Host" [value]="value()" tone="bad"></wm-fact>
    <wm-edit-row label="Header" [removable]="removable()" (remove)="log('remove')">
      <textarea wmAutoGrow singleLine class="wmField" [(ngModel)]="text"></textarea>
    </wm-edit-row>
    <wm-method [value]="method()"></wm-method>
    <button wmSwitch aria-label="Proxy" [(checked)]="on"></button>
    <wm-seg label="View" [options]="views" [(value)]="view"></wm-seg>
    <wm-save-bar [visible]="dirty()" [error]="error()" (save)="log('save')" (discard)="log('discard')"></wm-save-bar>
    <wm-empty text="No results"><button>New</button></wm-empty>
    <wm-list-row [summary]="summary()" [flags]="flags()" [proxy]="proxy()" (proxyChange)="log($event)"></wm-list-row>
    <wm-detail-head><b wmTitle>Title</b><button wmActions>Test</button></wm-detail-head>
  `,
})
class HostComponent {
  value = signal<string | undefined>("order-api");
  removable = signal(true);
  text = signal("");
  method = signal("post");
  on = signal(false);
  views = ["Form", "JSON"];
  view = signal("Form");
  dirty = signal(false);
  error = signal<string | undefined>(undefined);
  summary = signal<any>({ name: "Get order", method: "GET", url: "/api/v2/orders/1", status: 200 });
  flags = signal<any>({});
  proxy = signal<boolean | undefined>(undefined);
  events: unknown[] = [];

  log(event: unknown) {
    this.events.push(event);
  }
}

describe("UI building blocks", () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;

  const el = <T extends HTMLElement = HTMLElement>(selector: string): T =>
    fixture.nativeElement.querySelector(selector) as T;
  const all = <T extends HTMLElement = HTMLElement>(selector: string): T[] =>
    Array.from(fixture.nativeElement.querySelectorAll(selector) as NodeListOf<T>);
  const update = () => fixture.detectChanges();
  const pressSave = (): KeyboardEvent => {
    const event = new KeyboardEvent("keydown", { key: "s", ctrlKey: true, cancelable: true });
    window.dispatchEvent(event);
    return event;
  };

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    TestBed.inject(FaIconLibrary).addIconPacks(fas);
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    update();
  });
  afterEach(() => localStorage.clear());

  it("band shows a heading, a value and actions", () => {
    expect(el("wm-band h2").textContent).toBe("Response");
    expect(el("wm-band b").textContent).toBe("201");
    expect(el("wm-band .wmBandActions button").textContent).toBe("Add");
  });

  it("fact shows short values completely", () => {
    expect(el("wm-fact").textContent).toContain("order-api");
    expect(el("wm-fact button")).toBeNull();
    expect(el("wm-fact").classList).toContain("wmBad");
  });

  it("fact cuts very long values until Show all", () => {
    host.value.set(LONG);
    update();
    const button = el<HTMLButtonElement>("wm-fact button");
    expect(button.textContent?.trim()).toBe("Show all");
    expect(el("wm-fact .wmClamp")).not.toBeNull();

    button.click();
    update();

    expect(el("wm-fact .wmClamp")).toBeNull();
    expect(button.textContent?.trim()).toBe("Show less");
    expect(button.getAttribute("aria-expanded")).toBe("true");
  });

  it("edit row removes itself only when removable", () => {
    const button = el<HTMLButtonElement>("wm-edit-row button");
    expect(button.getAttribute("aria-label")).toBe("Remove Header");
    button.click();
    expect(host.events).toEqual(["remove"]);

    host.removable.set(false);
    update();
    expect(el("wm-edit-row button")).toBeNull();
  });

  it("text field grows with its text, also when the text is set from outside", async () => {
    const field = el<HTMLTextAreaElement>("textarea");
    const before = field.offsetHeight;

    host.text.set("word ".repeat(400));
    update();
    await fixture.whenStable();
    update();

    expect(field.offsetHeight).toBeGreaterThan(before);
    expect(field.scrollHeight).toBeLessThanOrEqual(field.offsetHeight + 1);
    expect(field.classList).toContain("wmLong");
  });

  it("single line text field takes no line break", () => {
    const enter = new KeyboardEvent("keydown", { key: "Enter", cancelable: true, bubbles: true });
    el("textarea").dispatchEvent(enter);

    expect(enter.defaultPrevented).toBeTrue();
  });

  it("method tag carries the method for its colour", () => {
    expect(el("wm-method").textContent).toBe("POST");
    expect(el("wm-method").dataset["method"]).toBe("POST");
  });

  it("switch reports and toggles its state", () => {
    const button = el<HTMLButtonElement>("[wmSwitch]");
    expect(button.getAttribute("role")).toBe("switch");
    expect(button.getAttribute("aria-checked")).toBe("false");

    button.click();
    update();

    expect(host.on()).toBeTrue();
    expect(button.getAttribute("aria-checked")).toBe("true");
  });

  it("segments select one value", () => {
    const buttons = all<HTMLButtonElement>("wm-seg button");
    expect(buttons.map(b => b.getAttribute("aria-pressed"))).toEqual(["true", "false"]);

    buttons[1].click();
    update();

    expect(host.view()).toBe("JSON");
    expect(buttons[1].getAttribute("aria-pressed")).toBe("true");
  });

  it("save bar is only there after a change", () => {
    expect(el("wm-save-bar button")).toBeNull();

    host.dirty.set(true);
    update();

    expect(el("wm-save-bar").textContent).toContain("Unsaved changes");
    const [discard, save] = all<HTMLButtonElement>("wm-save-bar button");
    discard.click();
    save.click();
    expect(host.events).toEqual(["discard", "save"]);
  });

  it("save bar shows an error and does not save then", () => {
    host.dirty.set(true);
    host.error.set("Invalid JSON");
    update();

    expect(el("wm-save-bar").textContent).toContain("Invalid JSON");
    expect(el<HTMLButtonElement>("wm-save-bar .btn-primary").disabled).toBeTrue();
    pressSave();
    expect(host.events).toEqual([]);
  });

  it("save bar saves with Ctrl+S only when something changed", () => {
    expect(pressSave().defaultPrevented).toBeFalse();

    host.dirty.set(true);
    update();

    expect(pressSave().defaultPrevented).toBeTrue();
    expect(host.events).toEqual(["save"]);
  });

  it("save bar does not save for read-only users", () => {
    const login = TestBed.inject(LoginService);
    spyOn(login, "isReadOnly").and.returnValue(true);
    host.dirty.set(true);
    update();

    pressSave();

    expect(host.events).toEqual([]);
    expect(el<HTMLButtonElement>("wm-save-bar .btn-primary").disabled).toBeTrue();
  });

  it("empty state shows its text and an action", () => {
    expect(el("wm-empty").textContent).toContain("No results");
    expect(el("wm-empty button")).not.toBeNull();
  });

  it("list row shows name, method, url and status", () => {
    expect(el("wm-list-row .wmListItemTitle").textContent).toBe("Get order");
    expect(el("wm-list-row .wmMethod").textContent).toBe("GET");
    expect(el("wm-list-row .wmPath").textContent).toBe("/api/v2/orders/1");
    expect(el("wm-list-row").textContent).toContain("200");
    expect(el("wm-list-row [wmSwitch]")).toBeNull();
  });

  it("list row shows flags and names them", () => {
    host.flags.set({ priority: "high", comment: "note", file: true, persistent: true });
    update();

    const labels = all("wm-list-row fa-icon[aria-label]").map(icon => icon.getAttribute("aria-label"));
    expect(labels).toEqual(["High priority", "Comment: note", "Body file", "Kept after restart"]);
  });

  it("list row asks to switch the proxy and does not select the row", () => {
    host.proxy.set(true);
    update();
    const clicked = jasmine.createSpy();
    fixture.nativeElement.addEventListener("click", clicked);

    el("wm-list-row [wmSwitch]").click();
    update();

    expect(host.events).toEqual([false]);
    expect(clicked).not.toHaveBeenCalled();
    // the state comes from outside
    expect(el("wm-list-row [wmSwitch]").getAttribute("aria-checked")).toBe("true");
  });

  it("detail head goes back to the list and hides the list", () => {
    const pane = TestBed.inject(PaneService);
    pane.openDetail();

    el("wm-detail-head [aria-label='Back']").click();
    el("wm-detail-head .wmToggleList").click();

    expect(pane.detailOpen()).toBeFalse();
    expect(pane.listHidden()).toBeTrue();
    expect(el("wm-detail-head .wmHeadActions").textContent).toContain("Test");
  });
});
