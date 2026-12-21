import { ComponentFixture, TestBed } from "@angular/core/testing";

import { CurlPreviewComponent } from "./curl-preview.component";
import { WiremockTestingModule } from "../../testing/wiremock-testing.module";

describe("CurlPreviewComponent", () => {
  let component: CurlPreviewComponent;
  let fixture: ComponentFixture<CurlPreviewComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [WiremockTestingModule],
    }).compileComponents();
  });

  beforeEach(() => {
    fixture = TestBed.createComponent(CurlPreviewComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it("should create", () => {
    expect(component).toBeTruthy();
  });
});
