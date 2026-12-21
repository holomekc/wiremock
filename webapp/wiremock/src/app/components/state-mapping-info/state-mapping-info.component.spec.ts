import { ComponentFixture, TestBed } from "@angular/core/testing";

import { StateMappingInfoComponent } from "./state-mapping-info.component";
import { WiremockTestingModule } from "../../testing/wiremock-testing.module";

describe("StateMappingInfoComponent", () => {
  let component: StateMappingInfoComponent;
  let fixture: ComponentFixture<StateMappingInfoComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [WiremockTestingModule],
    }).compileComponents();
  });

  beforeEach(() => {
    fixture = TestBed.createComponent(StateMappingInfoComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it("should create", () => {
    expect(component).toBeTruthy();
  });
});
