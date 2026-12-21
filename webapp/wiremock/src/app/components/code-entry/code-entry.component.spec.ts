import { ComponentFixture, TestBed } from "@angular/core/testing";

import { CodeEntryComponent } from "./code-entry.component";
import { WiremockTestingModule } from "../../testing/wiremock-testing.module";

describe("CodeEntryComponent", () => {
  let component: CodeEntryComponent;
  let fixture: ComponentFixture<CodeEntryComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [WiremockTestingModule],
    }).compileComponents();
  });

  beforeEach(() => {
    fixture = TestBed.createComponent(CodeEntryComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it("should create", () => {
    expect(component).toBeTruthy();
  });
});
