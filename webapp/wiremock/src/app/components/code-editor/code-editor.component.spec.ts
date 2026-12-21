import { ComponentFixture, TestBed } from "@angular/core/testing";

import { CodeEditorComponent } from "./code-editor.component";
import { WiremockTestingModule } from "../../testing/wiremock-testing.module";

describe("CodeEditorComponent", () => {
  let component: CodeEditorComponent;
  let fixture: ComponentFixture<CodeEditorComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [WiremockTestingModule],
    }).compileComponents();
  });

  beforeEach(() => {
    fixture = TestBed.createComponent(CodeEditorComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it("should create", () => {
    expect(component).toBeTruthy();
  });
});
