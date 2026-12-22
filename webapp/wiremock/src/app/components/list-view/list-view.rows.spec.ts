import "@angular/localize/init";
import { ComponentFixture, TestBed } from "@angular/core/testing";

import { ListViewComponent } from "./list-view.component";
import { WiremockTestingModule } from "../../testing/wiremock-testing.module";
import { of, throwError } from "rxjs";
import { StubMapping } from "../../model/wiremock/stub-mapping";
import { MessageService } from "../message/message.service";
import { WiremockService } from "../../services/wiremock.service";
import { TreeTestItem } from "../tree-view/tree-test-items";

describe("ListViewComponent rows", () => {
  let component: ListViewComponent;
  let fixture: ComponentFixture<ListViewComponent>;

  const rows = (): HTMLElement[] => Array.from(fixture.nativeElement.querySelectorAll("li.wmListItem"));
  const items = (count: number) => Array.from({ length: count }, (_, i) => new TreeTestItem("i" + i));
  const setItems = (value: TreeTestItem[]) => {
    fixture.componentRef.setInput("items", value);
    fixture.detectChanges();
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [WiremockTestingModule] }).compileComponents();
    fixture = TestBed.createComponent(ListViewComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it("shows pages only when one page is not enough", () => {
    setItems(items(20));
    expect(fixture.nativeElement.querySelector("ngb-pagination")).toBeNull();

    setItems(items(21));
    expect(fixture.nativeElement.querySelector("ngb-pagination")).not.toBeNull();
    expect(rows().length).toBe(20);
  });

  it("starts with the first page when the active item is not in the list", () => {
    fixture.componentRef.setInput("activeItem", new TreeTestItem("gone"));
    setItems(items(30));

    expect(component.page).toBe(1);
    expect(rows()[0].id).toBe("i0");
  });

  it("asks to open an item on click, not when the page changes", () => {
    const opened = jasmine.createSpy();
    component.itemOpen.subscribe(opened);
    setItems(items(30));

    component.onPageChange(2);
    fixture.detectChanges();
    expect(opened).not.toHaveBeenCalled();
    expect(component.activeItem!.getId()).toBe("i20");

    rows()[0].click();
    expect(opened).toHaveBeenCalledTimes(1);
  });

  it("moves with the arrow keys and selects with Enter", () => {
    setItems(items(3));
    rows()[0].focus();

    document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    fixture.detectChanges();
    expect(document.activeElement!.id).toBe("i1");

    document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    fixture.detectChanges();
    expect(component.activeItem!.getId()).toBe("i1");
  });

  it("switches the proxy only when the server agrees", () => {
    const service = TestBed.inject(WiremockService);
    const setMessage = spyOn(TestBed.inject(MessageService), "setMessage");
    const disable = spyOn(service, "disableProxy").and.returnValue(throwError(() => ({ status: 500 })));
    const item = new StubMapping().deserialize(<any>{
      uuid: "p",
      request: { method: "ANY", url: "/p" },
      response: { status: 200, proxyBaseUrl: "http://example.test" },
    });
    item.setProxy(true);
    fixture.componentRef.setInput("items", [item]);
    fixture.detectChanges();
    const toggle = rows()[0].querySelector<HTMLButtonElement>("[role=switch]")!;

    toggle.click();
    fixture.detectChanges();
    expect(toggle.getAttribute("aria-checked")).toBe("true");
    expect(setMessage).toHaveBeenCalled();

    disable.and.returnValue(of(undefined));
    toggle.click();
    fixture.detectChanges();
    expect(toggle.getAttribute("aria-checked")).toBe("false");
  });
});
