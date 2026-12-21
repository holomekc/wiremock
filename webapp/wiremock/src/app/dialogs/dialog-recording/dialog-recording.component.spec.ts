import { ComponentFixture, TestBed } from "@angular/core/testing";

import { DialogRecordingComponent } from "./dialog-recording.component";
import { WiremockTestingModule } from "../../testing/wiremock-testing.module";

describe("DialogRecordingComponent", () => {
  let component: DialogRecordingComponent;
  let fixture: ComponentFixture<DialogRecordingComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [WiremockTestingModule],
    }).compileComponents();
  });

  beforeEach(() => {
    fixture = TestBed.createComponent(DialogRecordingComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it("should create", () => {
    expect(component).toBeTruthy();
  });
});
