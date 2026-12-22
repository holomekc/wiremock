import { ComponentFixture, TestBed } from "@angular/core/testing";

import { UnmatchedComponent } from "./unmatched.component";
import { WiremockTestingModule } from "../../testing/wiremock-testing.module";

describe("UnmatchedComponent", () => {
  let component: UnmatchedComponent;
  let fixture: ComponentFixture<UnmatchedComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [WiremockTestingModule],
    }).compileComponents();
  });

  beforeEach(() => {
    fixture = TestBed.createComponent(UnmatchedComponent);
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
