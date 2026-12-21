import { ComponentFixture, TestBed } from "@angular/core/testing";

import { StateComponent } from "./state.component";
import { WiremockTestingModule } from "../../testing/wiremock-testing.module";

describe("StateComponent", () => {
  let component: StateComponent;
  let fixture: ComponentFixture<StateComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [WiremockTestingModule],
    }).compileComponents();
  });

  beforeEach(() => {
    fixture = TestBed.createComponent(StateComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it("should create", () => {
    expect(component).toBeTruthy();
  });
});
