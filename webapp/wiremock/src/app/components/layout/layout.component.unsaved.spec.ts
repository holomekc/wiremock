import { ChangeDetectionStrategy, Component, ViewChild } from "@angular/core";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { Subject } from "rxjs";
import { UnsavedChanges } from "../../interfaces/unsaved-changes";
import { Item } from "../../model/wiremock/item";
import { StubMapping } from "../../model/wiremock/stub-mapping";
import { WiremockTestingModule } from "../../testing/wiremock-testing.module";
import { LayoutComponent } from "./layout.component";

@Component({
  template: `<wm-layout
    [items]="items"
    [unsaved]="this"
    (activeItemChange)="chosen.push($event?.getId())"></wm-layout>`,
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
class PageComponent implements UnsavedChanges {
  @ViewChild(LayoutComponent) layout!: LayoutComponent;
  items: Item[] = [];
  chosen: (string | undefined)[] = [];
  dirty = false;
  detached = false;
  answer = new Subject<boolean>();
  asked = 0;

  confirmLeave() {
    this.asked++;
    return this.answer;
  }
}

describe("LayoutComponent with unsaved changes", () => {
  let fixture: ComponentFixture<PageComponent>;
  let page: PageComponent;
  let router: Router;

  const item = (id: string): Item =>
    new StubMapping().deserialize({ uuid: id, request: { url: "/" + id }, response: { status: 200 } } as any);
  const rows = (): HTMLElement[] => Array.from(fixture.nativeElement.querySelectorAll("li.wmListItem"));
  const highlighted = () => rows().findIndex(row => row.classList.contains("active"));
  const settle = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const click = async (index: number) => {
    rows()[index].click();
    await settle();
  };
  const show = async (...ids: string[]) => {
    page.items = ids.map(item);
    fixture.changeDetectorRef.markForCheck();
    await settle();
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [WiremockTestingModule],
      declarations: [PageComponent],
      providers: [provideRouter([{ path: "**", component: PageComponent }])],
    }).compileComponents();
    router = TestBed.inject(Router);
    await router.navigateByUrl("/mappings");
    fixture = TestBed.createComponent(PageComponent);
    page = fixture.componentInstance;
    await settle();
    await show("m1", "m2", "m3");
    page.chosen = [];
  });

  it("changes the item at once without edits", async () => {
    await click(1);

    expect(page.chosen).toEqual(["m2"]);
    expect(page.asked).toBe(0);
    expect(router.url).toContain("active=m2");
  });

  it("asks first and changes after Discard", async () => {
    page.dirty = true;
    await click(1);
    expect(page.asked).toBe(1);
    expect(page.chosen).toEqual([]);

    page.dirty = false;
    page.answer.next(true);
    await settle();

    expect(page.chosen).toEqual(["m2"]);
  });

  it("stays on the item with Keep editing", async () => {
    page.dirty = true;
    await click(1);

    page.answer.next(false);
    await settle();

    expect(page.chosen).toEqual([]);
    expect(highlighted()).toBe(0);
    expect(router.url).toContain("active=m1");
  });

  it("asks for a link to another item and restores the address", async () => {
    page.dirty = true;
    await router.navigateByUrl("/mappings?active=m3");
    await settle();
    expect(page.asked).toBe(1);

    page.answer.next(false);
    await settle();

    expect(router.url).toContain("active=m1");
    expect(page.chosen).toEqual([]);
  });

  it("tells the page about a link to another item", async () => {
    await router.navigateByUrl("/mappings?active=m3");
    await settle();

    expect(page.chosen).toEqual(["m3"]);
    expect(highlighted()).toBe(2);
  });

  it("keeps an edited item that is gone from the list", async () => {
    page.dirty = true;
    await show("m2", "m3");

    expect(page.chosen).toEqual([]);
    expect(page.layout.activeItem?.getId()).toBe("m1");
  });

  it("chooses the first item when an item without edits is gone", async () => {
    await show("m2", "m3");

    expect(page.chosen).toEqual(["m2"]);
  });

  it("does not change the item while searching", async () => {
    page.layout.lastSearch = "/m2";
    page.layout.onSearchChanged({ text: "/m2", caseSensitive: false } as any);
    await settle();

    expect(rows().length).toBe(1);
    expect(page.layout.activeItem?.getId()).toBe("m1");
  });

  it("leaves a new item alone when the list is loaded again", async () => {
    page.detached = true;
    page.layout.onActiveItemChange();
    page.chosen = [];
    await settle();

    await show("m1", "m2", "m3");

    expect(page.chosen).toEqual([]);
    expect(highlighted()).toBe(-1);
    expect(router.url).not.toContain("active");
  });
});
