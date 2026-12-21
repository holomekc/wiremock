import { ComponentFixture, TestBed } from "@angular/core/testing";

import { MatchedComponent } from "./matched.component";
import { WiremockTestingModule } from "../../testing/wiremock-testing.module";

describe("MatchedComponent", () => {
  let component: MatchedComponent;
  let fixture: ComponentFixture<MatchedComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [WiremockTestingModule],
    }).compileComponents();
  });

  beforeEach(() => {
    fixture = TestBed.createComponent(MatchedComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it("should create", () => {
    expect(component).toBeTruthy();
  });

  it("treats creating a stub as a write action", () => {
    const element: HTMLElement = fixture.nativeElement;
    const buttons = Array.from(element.querySelectorAll<HTMLButtonElement>("button")).filter(
      b => b.textContent?.includes("Create Stub") || b.getAttribute("aria-label") === "Create Stub options"
    );

    expect(buttons.length).toBe(2);
    buttons.forEach(b => expect(b.hasAttribute("wmWriteAction")).withContext(b.outerHTML).toBeTrue());
  });
});
