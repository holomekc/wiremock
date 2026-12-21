import { ComponentFixture, TestBed } from "@angular/core/testing";

import { MappingsComponent } from "./mappings.component";
import { WiremockTestingModule } from "../../testing/wiremock-testing.module";

describe("MappingsComponent", () => {
  let component: MappingsComponent;
  let fixture: ComponentFixture<MappingsComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [WiremockTestingModule],
    }).compileComponents();
  });

  beforeEach(() => {
    fixture = TestBed.createComponent(MappingsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it("should create", () => {
    expect(component).toBeTruthy();
  });
});
