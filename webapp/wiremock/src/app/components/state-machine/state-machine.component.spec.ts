import { ComponentFixture, TestBed } from "@angular/core/testing";

import { Scenario } from "../../model/wiremock/scenario";
import { WiremockTestingModule } from "../../testing/wiremock-testing.module";
import { StateMachineComponent } from "./state-machine.component";

const scenarioOf = (state = "Started", name = "s") =>
  new Scenario().deserialize({
    id: name,
    name,
    state,
    possibleStates: ["Started", "B"],
    mappings: [
      { uuid: "1", requiredScenarioState: "Started", newScenarioState: "B" },
      { uuid: "2", requiredScenarioState: "Started", newScenarioState: "B" },
      { uuid: "3", requiredScenarioState: "B" },
      { uuid: "4", newScenarioState: "Started" },
      { uuid: "5" },
    ].map(m => ({ ...m, request: { method: "GET", url: "/" + m.uuid }, response: {} })),
  } as any);

describe("StateMachineComponent", () => {
  let component: StateMachineComponent;
  let fixture: ComponentFixture<StateMachineComponent>;
  let host: HTMLElement;

  const show = (scenario: Scenario) => {
    fixture.componentRef.setInput("scenario", scenario);
    fixture.detectChanges();
  };
  const pointer = (target: Element, type: string, clientX: number, clientY: number, pointerId = 1) => {
    target.dispatchEvent(new PointerEvent(type, { clientX, clientY, pointerId, button: 0, bubbles: true }));
    fixture.detectChanges();
  };

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [WiremockTestingModule] });
    fixture = TestBed.createComponent(StateMachineComponent);
    component = fixture.componentInstance;
    host = fixture.nativeElement;
    host.style.cssText = "width: 400px; height: 500px";
    spyOn(host, "setPointerCapture");
    show(scenarioOf());
  });

  it("has an arrow and a link for every mapping, and none of them on top of another", () => {
    const labels = [...host.querySelectorAll<HTMLAnchorElement>("a")];
    expect(labels.map(a => a.getAttribute("href"))).toEqual(
      ["1", "2", "3", "4", "5"].map(i => "/mappings?active=" + i)
    );
    expect(host.querySelectorAll(".wmEdge").length).toBe(5);
    expect(new Set(component.diagram!.edges.map(edge => `${edge.x} ${edge.y}`)).size).toBe(5);
    expect(host.querySelector(".wmCurrentState")!.textContent).toContain("Started");
  });

  it("moves, and stays there when the scenario loads again", () => {
    const { x, y } = component.view;
    pointer(host, "pointerdown", 10, 10);
    pointer(host, "pointermove", 40, 30);
    pointer(host, "pointerup", 40, 30);
    pointer(host, "pointermove", 90, 90);
    expect([component.view.x, component.view.y]).toEqual([x + 30, y + 20]);

    show(scenarioOf("B"));
    expect(component.view.x).toBe(x + 30);

    show(scenarioOf("Started", "other"));
    expect(component.view.x).toBe(x);
  });

  it("zooms with two fingers and with the buttons", () => {
    const { scale } = component.view;
    pointer(host, "pointerdown", 100, 100, 1);
    pointer(host, "pointerdown", 200, 100, 2);
    pointer(host, "pointermove", 250, 100, 2);
    expect(component.view.scale).toBeCloseTo(scale * 1.5);

    component.fit();
    component.zoom(1 / 1.25);
    expect(component.view.scale).toBeCloseTo(scale / 1.25);
  });

  it("moves a state with its arrows", () => {
    const node = component.diagram!.nodes[1];
    const { x } = node;
    const path = component.diagram!.edges[0].path;
    const box = host.querySelectorAll(".wmNode")[1];
    pointer(box, "pointerdown", 100, 100);
    pointer(box, "pointermove", 150, 100);
    pointer(box, "pointerup", 150, 100);

    expect(component.diagram!.nodes[1].x).toBeCloseTo(x + 50 / component.view.scale);
    expect(component.diagram!.edges[0].path).not.toBe(path);

    show(scenarioOf("B"));
    expect(component.diagram!.nodes[1].x).toBeCloseTo(x + 50 / component.view.scale);
  });

  it("asks for another state", () => {
    const states: string[] = [];
    component.stateChange.subscribe(state => states.push(state));
    host.querySelector<HTMLInputElement>("input[aria-label='B']")!.click();

    expect(states).toEqual(["B"]);
  });
});
