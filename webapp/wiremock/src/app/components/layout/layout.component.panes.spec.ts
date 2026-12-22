import "@angular/localize/init";
import { Component, signal } from "@angular/core";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { ActivatedRoute, Params } from "@angular/router";
import { BehaviorSubject } from "rxjs";

import { WiremockTestingModule } from "../../testing/wiremock-testing.module";
import { TreeTestItem } from "../tree-view/tree-test-items";
import { PaneService } from "../../ui/pane.service";

@Component({
  selector: "wm-layout-host",
  // not standalone: importing the module here would bring its own router instead of the test route
  standalone: false,
  template: `<wm-layout [items]="items()" [supportsTreeView]="true">
    <ng-template #listActions><button class="listAction">New</button></ng-template>
    <ng-template #listMenu><button class="dropdown-item menuAction">Import</button></ng-template>
    <ng-template #listFilter><b class="filter">All</b></ng-template>
    <ng-template #actions let-item
      ><i class="action">{{ item?.getId() }}</i></ng-template
    >
    <ng-template #content let-item
      ><p class="content">{{ item?.getId() }}</p></ng-template
    >
  </wm-layout>`,
})
class LayoutHostComponent {
  items = signal<TreeTestItem[]>([]);
}

describe("LayoutComponent panes", () => {
  let fixture: ComponentFixture<LayoutHostComponent>;
  let pane: PaneService;
  let params: BehaviorSubject<Params>;

  const el = <T extends HTMLElement = HTMLElement>(selector: string): T =>
    fixture.nativeElement.querySelector(selector);
  const load = () => {
    fixture.componentInstance.items.set([new TreeTestItem("one"), new TreeTestItem("two", "/f")]);
    fixture.detectChanges();
  };
  const create = (active?: string) => {
    params.next(active ? { active } : {});
    fixture = TestBed.createComponent(LayoutHostComponent);
    fixture.detectChanges();
  };

  beforeEach(async () => {
    localStorage.clear();
    params = new BehaviorSubject<Params>({});
    await TestBed.configureTestingModule({
      imports: [WiremockTestingModule],
      declarations: [LayoutHostComponent],
      providers: [{ provide: ActivatedRoute, useValue: { queryParams: params } }],
    }).compileComponents();
    pane = TestBed.inject(PaneService);
  });
  afterEach(() => localStorage.clear());

  it("shows the templates of the page", () => {
    create();
    load();

    expect(el(".listAction")).not.toBeNull();
    expect(el(".menuAction")).not.toBeNull();
    expect(el(".filter")).not.toBeNull();
    expect(el(".action").textContent).toBe("one");
    expect(el(".content").textContent).toBe("one");
  });

  it("switches Match case next to the search", () => {
    create();
    load();
    const type = (text: string) => {
      const field = el<HTMLInputElement>("#wmSearchInput");
      field.value = text;
      field.dispatchEvent(new Event("input"));
      jasmine.clock().tick(1000);
      fixture.detectChanges();
    };
    const matchCase = () => el("#wmMatchCase");
    jasmine.clock().install();
    try {
      type("ONE");
      expect(el('li[id="one"]')).not.toBeNull();
      expect(matchCase().getAttribute("aria-pressed")).toBe("false");

      matchCase().click();
      jasmine.clock().tick(1000);
      fixture.detectChanges();

      expect(matchCase().getAttribute("aria-pressed")).toBe("true");
      expect(el('li[id="one"]')).toBeNull();
    } finally {
      jasmine.clock().uninstall();
    }
  });

  it("starts with the list and opens the detail on click, also for the selected item", () => {
    create();
    load();
    expect(pane.detailOpen()).toBeFalse();

    el('li[id="one"]').click();
    fixture.detectChanges();

    expect(pane.detailOpen()).toBeTrue();
    expect(el("wm-layout").classList).toContain("wmDetailOpen");

    el("[aria-label='Back']").click();
    fixture.detectChanges();
    expect(el("wm-layout").classList).not.toContain("wmDetailOpen");
  });

  it("starts with the detail when the link names an item", () => {
    create("one");

    expect(pane.detailOpen()).toBeTrue();
  });

  it("returns to the list when the link names no item any more", () => {
    create("one");
    expect(pane.detailOpen()).toBeTrue();

    params.next({});

    expect(pane.detailOpen()).toBeFalse();
  });

  it("does not open the detail when the layout selects an item itself", () => {
    create();
    load();

    params.next({ active: "one" });

    expect(pane.detailOpen()).toBeFalse();
  });

  it("changes the list width with the keyboard and remembers it", () => {
    create();
    const grip = el("[role=separator]");
    const start = PaneService.DEFAULT_WIDTH;
    expect(grip.getAttribute("aria-valuenow")).toBe(String(start));

    grip.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    fixture.detectChanges();
    expect(pane.width()).toBe(start + 16);
    expect(grip.getAttribute("aria-valuenow")).toBe(String(start + 16));

    grip.dispatchEvent(new KeyboardEvent("keydown", { key: "Home", bubbles: true }));
    expect(pane.width()).toBe(PaneService.MIN_WIDTH);
    expect(localStorage.getItem("wm.list.width")).toBe(String(PaneService.MIN_WIDTH));
  });

  it("changes the list width by dragging", () => {
    create();
    const grip = el("[role=separator]");
    spyOn(grip, "setPointerCapture");
    const pointer = (type: string, clientX: number) =>
      grip.dispatchEvent(new PointerEvent(type, { clientX, pointerId: 1, button: 0, bubbles: true }));

    pointer("pointermove", 500);
    expect(pane.width()).toBe(PaneService.DEFAULT_WIDTH);

    pointer("pointerdown", 100);
    pointer("pointermove", 150);
    expect(pane.width()).toBe(PaneService.DEFAULT_WIDTH + 50);
    pointer("pointerup", 150);
    pointer("pointermove", 300);

    expect(pane.width()).toBe(PaneService.DEFAULT_WIDTH + 50);
    expect(localStorage.getItem("wm.list.width")).toBe(String(PaneService.DEFAULT_WIDTH + 50));
  });

  it("hides the list", () => {
    create();
    el(".wmToggleList").click();
    fixture.detectChanges();

    expect(el("wm-layout").classList).toContain("wmListHidden");
  });

  it("switches between folders and a flat list", () => {
    create();
    load();
    expect(el("wm-tree-view")).not.toBeNull();

    el("#wmShowFolders").click();
    fixture.detectChanges();

    expect(el("wm-tree-view")).toBeNull();
    expect(el("wm-list-view")).not.toBeNull();
  });

  it("says when nothing is there, but not before the items are loaded", () => {
    create();
    expect(el("wm-empty")).toBeNull();

    load();
    expect(el("wm-empty")).toBeNull();

    fixture.componentInstance.items.set([]);
    fixture.detectChanges();
    expect(el("wm-empty")).not.toBeNull();
  });
});
