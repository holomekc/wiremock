import { ComponentFixture, fakeAsync, TestBed, tick } from "@angular/core/testing";
import { of, throwError } from "rxjs";
import { delay } from "rxjs/operators";

import { WiremockService } from "../../services/wiremock.service";
import { LoginService } from "../../services/login.service";
import { WiremockTestingModule } from "../../testing/wiremock-testing.module";
import { StateComponent } from "./state.component";

const NAME = "Käufe & a/b";

describe("StateComponent", () => {
  let component: StateComponent;
  let fixture: ComponentFixture<StateComponent>;
  let service: jasmine.SpyObj<WiremockService>;

  const mapping = (uuid: string, requiredScenarioState?: string, newScenarioState?: string) => ({
    uuid,
    request: { method: "GET", url: "/" + uuid },
    response: { status: 200 },
    requiredScenarioState,
    newScenarioState,
  });
  const el = <T extends HTMLElement = HTMLElement>(selector: string): T =>
    fixture.nativeElement.querySelector(selector);
  const all = (selector: string): HTMLElement[] => [...fixture.nativeElement.querySelectorAll(selector)];
  const links = () => all("a[href^='/mappings']").map(a => a.getAttribute("href"));
  const HREFS = ["1", "2", "3"].map(id => "/mappings?active=" + id);
  const settle = () => {
    for (let i = 0; i < 3; i++) {
      fixture.detectChanges();
      tick(200);
    }
    fixture.detectChanges();
  };
  const create = () => {
    fixture = TestBed.createComponent(StateComponent);
    component = fixture.componentInstance;
    settle();
  };

  beforeEach(() => {
    localStorage.removeItem("wm.scenario.view");
    service = jasmine.createSpyObj<WiremockService>("WiremockService", [
      "getScenarios",
      "setScenario",
      "resetScenario",
      "resetScenarios",
    ]);
    service.getScenarios.and.returnValue(
      of({
        scenarios: [
          {
            id: NAME,
            name: NAME,
            state: "Started",
            possibleStates: ["Paid", "Started"],
            mappings: [mapping("1", "Started", "Paid"), mapping("2", "Paid"), mapping("3", undefined, "Paid")],
          },
        ],
      } as any).pipe(delay(1))
    );
    service.setScenario.and.returnValue(of({} as any));
    service.resetScenario.and.returnValue(of({} as any));
    TestBed.configureTestingModule({
      imports: [WiremockTestingModule],
      providers: [{ provide: WiremockService, useValue: service }],
    });
  });
  afterEach(() => localStorage.removeItem("wm.scenario.view"));

  it("shows each state with its mappings, the current one marked", fakeAsync(() => {
    create();

    expect(all(".wmStateName").map(e => e.textContent)).toEqual(["Started", "Paid", "Any state"]);
    expect(el(".wmCurrentState").textContent).toContain("Started");
    expect(el(".wmCurrentState").textContent).toContain("Current");
    expect(links()).toEqual(HREFS);
    expect(el("wm-detail-head").textContent).toContain("3 mappings, 2 states");
  }));

  it("links every mapping of the diagram and remembers the view", fakeAsync(() => {
    create();
    component.setView("Diagram");
    fixture.detectChanges();
    expect(links().sort()).toEqual([...HREFS].sort());

    create();
    expect(component.view).toBe("Diagram");
  }));

  it("sets the state and waits for the server to show it", fakeAsync(() => {
    create();
    const radios = all("input[type=radio]") as HTMLInputElement[];
    service.setScenario.and.returnValue(throwError(() => ({ status: 500 })));

    radios[1].click();
    settle();

    expect(service.setScenario).toHaveBeenCalledOnceWith(NAME, "Paid");
    expect(radios.map(radio => radio.checked)).toEqual([true, false]);
  }));

  it("resets one scenario", fakeAsync(() => {
    create();
    all("button")
      .find(button => button.textContent?.trim() === "Reset")!
      .click();

    expect(service.resetScenario).toHaveBeenCalledOnceWith(NAME);
    settle();
    expect(service.getScenarios).toHaveBeenCalledTimes(2);
  }));

  it("does not let read-only users change anything", fakeAsync(() => {
    spyOn(TestBed.inject(LoginService), "isReadOnly").and.returnValue(true);
    create();

    expect(all("[wmWriteAction]").length).toBe(4);
    expect(all("[wmWriteAction]:not(:disabled)").length).toBe(0);
  }));
});
