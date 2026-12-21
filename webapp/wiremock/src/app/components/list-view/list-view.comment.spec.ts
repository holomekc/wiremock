// ngb-pagination needs $localize, which only the app build polyfills
import "@angular/localize/init";
import { ComponentFixture, TestBed } from "@angular/core/testing";

import { ListViewComponent } from "./list-view.component";
import { WiremockTestingModule } from "../../testing/wiremock-testing.module";
import { StubMapping } from "../../model/wiremock/stub-mapping";

describe("ListViewComponent comments", () => {
  let fixture: ComponentFixture<ListViewComponent>;

  const mapping = (id: string, comment?: string): StubMapping =>
    new StubMapping().deserialize(<any>{
      uuid: id,
      request: { method: "GET", url: "/" + id },
      response: { status: 200 },
      metadata: comment ? { "wiremock-gui": { comment } } : undefined,
    });

  const indicator = (id: string): HTMLElement | null =>
    fixture.nativeElement.querySelector(`li[id="${id}"] .wmCommentIndicator`);

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [WiremockTestingModule],
    }).compileComponents();
    fixture = TestBed.createComponent(ListViewComponent);
    fixture.detectChanges();
  });

  it("shows an indicator with the first comment line only for commented mappings", () => {
    fixture.componentRef.setInput("items", [mapping("a", "first\nsecond"), mapping("b")]);
    fixture.detectChanges();

    expect(indicator("a")!.getAttribute("aria-label")).toBe("Comment: first …");
    expect(indicator("b")).toBeNull();
  });
});
