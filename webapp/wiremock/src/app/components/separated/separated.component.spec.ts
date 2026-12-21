import { ComponentFixture, TestBed } from "@angular/core/testing";

import { SeparatedComponent } from "./separated.component";
import { WiremockTestingModule } from "../../testing/wiremock-testing.module";

describe("SeparatedComponent", () => {
  let component: SeparatedComponent;
  let fixture: ComponentFixture<SeparatedComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [WiremockTestingModule],
    }).compileComponents();
  });

  beforeEach(() => {
    fixture = TestBed.createComponent(SeparatedComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it("should create", () => {
    expect(component).toBeTruthy();
  });
});
