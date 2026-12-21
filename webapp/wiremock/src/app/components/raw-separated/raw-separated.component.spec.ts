import { ComponentFixture, TestBed } from "@angular/core/testing";

import { RawSeparatedComponent } from "./raw-separated.component";
import { WiremockTestingModule } from "../../testing/wiremock-testing.module";

describe("RawSeparatedComponent", () => {
  let component: RawSeparatedComponent;
  let fixture: ComponentFixture<RawSeparatedComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [WiremockTestingModule],
    }).compileComponents();
  });

  beforeEach(() => {
    fixture = TestBed.createComponent(RawSeparatedComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it("should create", () => {
    expect(component).toBeTruthy();
  });
});
