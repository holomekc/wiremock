import { ComponentFixture, TestBed } from "@angular/core/testing";
import { of, throwError } from "rxjs";

import { TreeViewComponent } from "./tree-view.component";
import { WiremockTestingModule } from "../../testing/wiremock-testing.module";
import { Item } from "../../model/wiremock/item";
import { StubMapping } from "../../model/wiremock/stub-mapping";
import { WiremockService } from "../../services/wiremock.service";
import { MessageService } from "../message/message.service";
import { createNestedItems, TreeTestItem } from "./tree-test-items";

describe("TreeViewComponent rows", () => {
  let component: TreeViewComponent;
  let fixture: ComponentFixture<TreeViewComponent>;

  const rows = (): HTMLElement[] => Array.from(fixture.nativeElement.querySelectorAll("li.wmListItem"));
  const rowIds = (): string[] => rows().map(li => li.id);
  const row = (id: string): HTMLElement => rows().find(li => li.id === id)!;
  const title = (id: string): string | undefined => row(id).querySelector(".wmListItemTitle")?.textContent?.trim();
  const setItems = (items: Item[]) => {
    fixture.componentRef.setInput("items", items);
    fixture.detectChanges();
  };
  const press = (key: string) => {
    document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
    fixture.detectChanges();
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [WiremockTestingModule] }).compileComponents();
    fixture = TestBed.createComponent(TreeViewComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it("joins folders that only contain one folder", () => {
    setItems([
      new TreeTestItem("s1", "/com/example/shop"),
      new TreeTestItem("p1", "/com/example/pay/v1"),
      new TreeTestItem("p2", "/com/example/pay/v1"),
    ]);
    expect(rowIds()).toEqual(["com/example"]);
    expect(title("com/example")).toBe("com/example");

    row("com/example").click();
    fixture.detectChanges();

    expect(rowIds()).toEqual(["com/example", "com/example/pay/v1", "com/example/shop"]);
    expect(title("com/example/pay/v1")).toBe("pay/v1");
    expect(row("com/example").getAttribute("aria-level")).toBe("1");
    expect(row("com/example/pay/v1").getAttribute("aria-level")).toBe("2");

    row("com/example/pay/v1").click();
    fixture.detectChanges();
    expect(rowIds()).toEqual(["com/example", "com/example/pay/v1", "p1", "p2", "com/example/shop"]);

    row("com/example").click();
    fixture.detectChanges();
    expect(rowIds()).toEqual(["com/example"]);
  });

  it("shows how many items a folder contains, sub folders included", () => {
    setItems([new TreeTestItem("a1", "/a"), new TreeTestItem("ab1", "/a/b"), new TreeTestItem("c1", "/c")]);

    expect(row("a").querySelector(".wmFolderCount")!.textContent!.trim()).toBe("2");
    expect(row("c").querySelector(".wmFolderCount")!.textContent!.trim()).toBe("1");
  });

  it("asks to open an item on every click, but selects it only once", () => {
    const opened = jasmine.createSpy();
    const selected = jasmine.createSpy();
    component.itemOpen.subscribe(opened);
    component.activeItemChange.subscribe(selected);
    setItems([new TreeTestItem("x", "/f"), new TreeTestItem("root")]);

    row("root").click();
    row("root").click();
    row("f").click();

    expect(opened).toHaveBeenCalledTimes(2);
    expect(selected).toHaveBeenCalledTimes(1);
  });

  it("is one tab stop and moves with the arrow keys", () => {
    setItems([new TreeTestItem("a1", "/a"), new TreeTestItem("root")]);
    const tabStops = () =>
      rows()
        .filter(li => li.tabIndex === 0)
        .map(li => li.id);
    expect(tabStops()).toEqual(["a"]);
    document.body.appendChild(fixture.nativeElement);
    row("a").focus();

    press("ArrowRight");
    expect(rowIds()).toEqual(["a", "a1", "root"]);
    press("ArrowRight");
    expect(document.activeElement!.id).toBe("a1");
    expect(tabStops()).toEqual(["a1"]);
    press("ArrowLeft");
    expect(document.activeElement!.id).toBe("a");
    press("ArrowLeft");
    expect(rowIds()).toEqual(["a", "root"]);
    press("End");
    expect(document.activeElement!.id).toBe("root");

    press("Enter");
    expect(component.activeItem!.getId()).toBe("root");
    expect(row("root").getAttribute("aria-selected")).toBe("true");
  });

  it("moves the tab stop to an item that is selected from outside", () => {
    const items = [new TreeTestItem("one"), new TreeTestItem("two")];
    setItems(items);

    fixture.componentRef.setInput("activeItem", items[1]);
    fixture.detectChanges();

    expect(row("two").tabIndex).toBe(0);
    expect(row("one").tabIndex).toBe(-1);
  });

  describe("proxy switch", () => {
    let service: WiremockService;
    const toggle = (): HTMLButtonElement => row("p").querySelector("[role=switch]")!;

    beforeEach(() => {
      service = TestBed.inject(WiremockService);
      const item = new StubMapping().deserialize(<any>{
        uuid: "p",
        request: { method: "ANY", url: "/p" },
        response: { status: 200, proxyBaseUrl: "http://example.test" },
      });
      item.setProxy(true);
      setItems([item]);
    });

    it("switches the proxy off and on", () => {
      const disable = spyOn(service, "disableProxy").and.returnValue(of(undefined));
      const enable = spyOn(service, "enableProxy").and.returnValue(of(undefined));
      expect(toggle().getAttribute("aria-checked")).toBe("true");

      toggle().click();
      fixture.detectChanges();
      expect(disable).toHaveBeenCalledOnceWith("p");
      expect(toggle().getAttribute("aria-checked")).toBe("false");

      toggle().click();
      fixture.detectChanges();
      expect(enable).toHaveBeenCalledOnceWith("p");
      expect(toggle().getAttribute("aria-checked")).toBe("true");
      expect(component.activeItem).toBeUndefined();
    });

    it("keeps its state and shows a message when the server refuses", () => {
      spyOn(service, "disableProxy").and.returnValue(throwError(() => ({ status: 500, message: "boom" })));
      const setMessage = spyOn(TestBed.inject(MessageService), "setMessage");

      toggle().click();
      fixture.detectChanges();

      expect(toggle().getAttribute("aria-checked")).toBe("true");
      expect(setMessage).toHaveBeenCalled();
    });
  });

  it("asks each folder for its items only once per load", () => {
    const items = createNestedItems(2000);
    setItems(items);
    expect(rows().length).toBe(10);
    const calls = items.reduce((sum, item) => sum + item.titleCalls + item.subtitleCalls, 0);

    // closed folders cost nothing
    expect(calls).toBe(0);
  });
});
