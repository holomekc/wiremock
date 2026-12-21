import { ComponentFixture, TestBed } from "@angular/core/testing";

import { MappingTestComponent } from "./mapping-test.component";
import { WiremockTestingModule } from "../../testing/wiremock-testing.module";

describe("MappingTestComponent", () => {
  let component: MappingTestComponent;
  let fixture: ComponentFixture<MappingTestComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [WiremockTestingModule],
    }).compileComponents();
  });

  beforeEach(() => {
    fixture = TestBed.createComponent(MappingTestComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it("should create", () => {
    expect(component).toBeTruthy();
  });
});
