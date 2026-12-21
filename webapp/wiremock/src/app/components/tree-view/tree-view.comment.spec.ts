import { ComponentFixture, TestBed } from "@angular/core/testing";

import { TreeViewComponent } from "./tree-view.component";
import { WiremockTestingModule } from "../../testing/wiremock-testing.module";
import { Item } from "../../model/wiremock/item";
import { StubMapping } from "../../model/wiremock/stub-mapping";

describe("TreeViewComponent comments", () => {
  let fixture: ComponentFixture<TreeViewComponent>;

  const mapping = (id: string, comment?: string, folder?: string): StubMapping =>
    new StubMapping().deserialize(<any>{
      uuid: id,
      request: { method: "GET", url: "/" + id },
      response: { status: 200 },
      metadata: { "wiremock-gui": { folder, comment } },
    });

  const row = (id: string): HTMLElement => fixture.nativeElement.querySelector(`li[id="${id}"]`);
  const indicator = (id: string): HTMLElement | null => row(id).querySelector(".wmCommentIndicator");
  const setItems = (items: Item[]) => {
    fixture.componentRef.setInput("items", items);
    fixture.detectChanges();
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [WiremockTestingModule],
    }).compileComponents();
    fixture = TestBed.createComponent(TreeViewComponent);
    fixture.detectChanges();
  });

  it("shows an indicator with the first comment line only for commented mappings", () => {
    setItems([mapping("a", "first line\nsecond line"), mapping("b")]);

    expect(indicator("a")).not.toBeNull();
    expect(indicator("a")!.getAttribute("aria-label")).toBe("Comment: first line …");
    expect(indicator("b")).toBeNull();
  });

  it("shows no indicator on folders", () => {
    setItems([mapping("a", "note", "/f")]);

    expect(indicator("f")).toBeNull();
  });

  it("updates the indicator when a reload brings a changed mapping object", () => {
    setItems([mapping("a", "old"), mapping("b")]);

    setItems([mapping("a", "new"), mapping("b", "added")]);

    expect(indicator("a")!.getAttribute("aria-label")).toBe("Comment: new");
    expect(indicator("b")!.getAttribute("aria-label")).toBe("Comment: added");

    setItems([mapping("a"), mapping("b", "added")]);

    expect(indicator("a")).toBeNull();
  });
});
