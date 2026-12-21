import { ComponentFixture, TestBed } from "@angular/core/testing";

import { TreeViewComponent } from "./tree-view.component";
import { WiremockTestingModule } from "../../testing/wiremock-testing.module";
import { Item } from "../../model/wiremock/item";
import { TreeTestItem } from "./tree-test-items";

describe("TreeViewComponent", () => {
  let component: TreeViewComponent;
  let fixture: ComponentFixture<TreeViewComponent>;

  const createItems = (): TreeTestItem[] => [
    new TreeTestItem("root-item"),
    new TreeTestItem("a-1", "/a"),
    new TreeTestItem("a-2", "/a"),
    new TreeTestItem("ab-1", "/a/b"),
    new TreeTestItem("c-1", "/c"),
  ];

  const rows = (): HTMLElement[] => Array.from(fixture.nativeElement.querySelectorAll("li.wmListItem"));
  const rowIds = (): string[] => rows().map(li => li.id);
  const row = (id: string): HTMLElement => rows().find(li => li.id === id)!;
  const setItems = (items: Item[]) => {
    fixture.componentRef.setInput("items", items);
    fixture.detectChanges();
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [WiremockTestingModule],
    }).compileComponents();
  });

  beforeEach(() => {
    fixture = TestBed.createComponent(TreeViewComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it("should create", () => {
    expect(component).toBeTruthy();
  });

  it("shows collapsed folders first and opens a folder on click", () => {
    setItems(createItems());

    expect(rowIds()).toEqual(["a", "c", "root-item"]);

    row("a").click();
    fixture.detectChanges();

    expect(rowIds()).toEqual(["a", "a/b", "a-1", "a-2", "c", "root-item"]);
    expect(row("a").querySelector(".wmListItemTitle")!.textContent).toBe("a");
    expect(row("a-1").querySelector(".wmListItemTitle")!.textContent).toBe("title-a-1");
    expect(row("a-1").querySelector(".wmListItemSubtitle")!.textContent).toBe("subtitle-a-1");
    expect(row("a/b").classList).toContain("depth-1");
    expect(row("a/b").classList).toContain("wmFolderContainer");
    expect(row("a/b").querySelectorAll(".line").length).toBe(1);

    row("a").click();
    fixture.detectChanges();

    expect(rowIds()).toEqual(["a", "c", "root-item"]);
  });

  it("selects an item and keeps folders open after a reload", () => {
    const selected: Item[] = [];
    component.activeItemChange.subscribe(item => selected.push(item));
    setItems(createItems());
    row("a").click();
    fixture.detectChanges();

    row("a-2").click();
    fixture.detectChanges();

    expect(selected.map(i => i.getId())).toEqual(["a-2"]);
    expect(row("a-2").classList).toContain("active");

    setItems(createItems());

    expect(rowIds()).toEqual(["a", "a/b", "a-1", "a-2", "c", "root-item"]);
  });

  it("opens the folders of the active item", () => {
    const items = createItems();
    fixture.componentRef.setInput(
      "activeItem",
      items.find(i => i.getId() === "ab-1")
    );
    setItems(items);

    expect(rowIds()).toEqual(["a", "a/b", "ab-1", "a-1", "a-2", "c", "root-item"]);
    expect(row("ab-1").classList).toContain("active");
  });

  it("does not compute titles again when the view is checked", () => {
    const items = createItems();
    setItems(items);
    items.forEach(item => {
      item.titleCalls = 0;
      item.subtitleCalls = 0;
    });

    // opening a folder checks the view again
    row("c").click();
    fixture.detectChanges();
    fixture.detectChanges();

    const item = (id: string) => items.find(i => i.getId() === id)!;
    expect(item("root-item").titleCalls).toBe(0);
    expect(item("root-item").subtitleCalls).toBe(0);
    expect(item("c-1").titleCalls).toBe(1);
    expect(item("c-1").subtitleCalls).toBe(1);
  });

  it("keeps the DOM of unchanged rows when the items are reloaded", () => {
    setItems(createItems());
    const before = row("root-item");

    setItems(createItems());

    expect(row("root-item")).toBe(before);
  });

  it("uses OnPush change detection", () => {
    expect((TreeViewComponent as any).ɵcmp.onPush).toBeTrue();
  });
});
