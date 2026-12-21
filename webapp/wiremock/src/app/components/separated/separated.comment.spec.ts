import { ComponentFixture, TestBed } from "@angular/core/testing";

import { SeparatedComponent } from "./separated.component";
import { WiremockTestingModule } from "../../testing/wiremock-testing.module";
import { StubMapping } from "../../model/wiremock/stub-mapping";
import { ServeEvent } from "../../model/wiremock/serve-event";

describe("SeparatedComponent comment", () => {
  let fixture: ComponentFixture<SeparatedComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [WiremockTestingModule],
    }).compileComponents();
    fixture = TestBed.createComponent(SeparatedComponent);
  });

  it("offers the comment editor for mappings", () => {
    fixture.componentRef.setInput(
      "activeItem",
      new StubMapping().deserialize(<any>{ uuid: "a", request: { url: "/a" }, response: { status: 200 } })
    );
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector("wm-mapping-comment")).not.toBeNull();
  });

  it("offers no comment editor for requests", () => {
    fixture.componentRef.setInput(
      "activeItem",
      new ServeEvent().deserialize(<any>{
        id: "e",
        request: { url: "/a", method: "GET", headers: {}, loggedDate: 1734739200000 },
        responseDefinition: { status: 200 },
        response: { status: 200 },
      })
    );
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector("wm-mapping-comment")).toBeNull();
  });
});
