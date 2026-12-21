import { ComponentFixture, TestBed } from "@angular/core/testing";

import { StateMachineComponent } from "./state-machine.component";
import { WiremockTestingModule } from "../../testing/wiremock-testing.module";

describe("StateMachineComponent", () => {
  let component: StateMachineComponent;
  let fixture: ComponentFixture<StateMachineComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [WiremockTestingModule],
    }).compileComponents();
  });

  beforeEach(() => {
    fixture = TestBed.createComponent(StateMachineComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it("should create", () => {
    expect(component).toBeTruthy();
  });
});
