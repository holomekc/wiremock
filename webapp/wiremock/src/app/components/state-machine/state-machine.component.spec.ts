import { ComponentFixture, TestBed } from "@angular/core/testing";

import { Scenario } from "../../model/wiremock/scenario";
import { WiremockTestingModule } from "../../testing/wiremock-testing.module";
import { StateMachineComponent } from "./state-machine.component";

const scenarioOf = (state = "Started", name = "s") =>
  new Scenario().deserialize({
    id: name,
    name,
    state,
    possibleStates: ["Started", "B", "C"],
    mappings: [
      { uuid: "1", name: "To B", requiredScenarioState: "Started", newScenarioState: "B" },
      { uuid: "2", requiredScenarioState: "Started", newScenarioState: "B" },
      { uuid: "3", requiredScenarioState: "B" },
      { uuid: "4", newScenarioState: "Started" },
      { uuid: "5" },
      { uuid: "6", requiredScenarioState: "B", newScenarioState: "C" },
    ].map(m => ({ ...m, request: { method: "GET", url: "/" + m.uuid }, response: {} })),
  } as any);

describe("StateMachineComponent", () => {
  let fixture: ComponentFixture<StateMachineComponent>;
  let host: HTMLElement;

  const show = (scenario: Scenario) => {
    fixture.componentRef.setInput("scenario", scenario);
    fixture.detectChanges();
  };
  const fire = (target: Element, event: Event) => {
    target.dispatchEvent(event);
    fixture.detectChanges();
  };
  const pointer = (target: Element, type: string, clientX = 0, clientY = 0, pointerId = 1) =>
    fire(target, new PointerEvent(type, { clientX, clientY, pointerId, button: 0, bubbles: true }));
  const drag = (target: Element, dx: number, dy: number) => {
    pointer(target, "pointerdown", 100, 100);
    pointer(target, "pointermove", 100 + dx, 100 + dy);
    pointer(target, "pointerup", 100 + dx, 100 + dy);
  };
  const click = (name: string) => {
    [...host.querySelectorAll<HTMLElement>(".wmZoom button")]
      .find(button => [button.textContent!.trim(), button.ariaLabel].includes(name))!
      .click();
    fixture.detectChanges();
  };
  const view = () => {
    const { a: scale, e: x, f: y } = new DOMMatrix(host.querySelector<HTMLElement>(".wmStage")!.style.transform);
    return { x, y, scale };
  };
  const card = (state: string) => host.querySelector(`.wmState[title='${state}']`)!.closest<HTMLElement>(".wmNode")!;
  const link = (id: string) => host.querySelector<HTMLElement>(`a[href='/mappings?active=${id}']`)!;
  const linksIn = (selector: string) =>
    [...host.querySelectorAll(selector + " a")].map(a => a.getAttribute("href")!.slice(-1));
  /** The arrows with the class, by the first mapping on their label. */
  const arrows = (cssClass: string) => {
    const labels = [...host.querySelectorAll(".wmLabel")];
    return [...host.querySelectorAll(".wmEdge")].flatMap((edge, i) =>
      edge.classList.contains(cssClass) ? labels[i].querySelector("a")!.getAttribute("href")!.slice(-1) : []
    );
  };

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [WiremockTestingModule] });
    fixture = TestBed.createComponent(StateMachineComponent);
    host = fixture.nativeElement;
    host.style.cssText = "width: 400px; height: 500px";
    spyOn(host, "setPointerCapture");
    show(scenarioOf());
  });

  it("links every mapping, on its arrow or in the card of the state it keeps", () => {
    expect(linksIn(".wmLabel")).toEqual(["1", "2", "4", "6"]);
    expect(linksIn(".wmNode")).toEqual(["3", "5"]);
    expect(card("B").contains(link("3"))).toBeTrue();
    expect(link("1").title).toBe("To B\nGET /1");
    expect(host.querySelectorAll(".wmEdge").length).toBe(3);
  });

  it("needs no more space than the layout has for it", () => {
    host.querySelectorAll<HTMLElement>(".wmNode, .wmLabel").forEach(box => {
      expect(box.scrollHeight).toBe(box.clientHeight);
      expect(box.scrollWidth).toBe(box.clientWidth);
    });
    expect(link("1").closest<HTMLElement>(".wmLabel")!.offsetHeight).toBe(74);
    expect(card("B").querySelector<HTMLElement>(".wmKept")!.offsetHeight).toBe(43);
  });

  it("marks the current state and what can happen next", () => {
    expect(card("Started").classList).toContain("wmCurrentState");
    expect(arrows("wmNext")).toEqual(["1", "4"]);

    show(scenarioOf("B"));
    expect([...host.querySelectorAll(".wmCurrentState")]).toEqual([card("B")]);
    expect(arrows("wmNext")).toEqual(["4", "6"]);
  });

  it("highlights the arrows of a card or a label", () => {
    pointer(card("B"), "pointerenter");
    expect(arrows("wmActive")).toEqual(["1", "6"]);

    pointer(card("B"), "pointerleave");
    expect(arrows("wmActive")).toEqual([]);

    fire(link("4"), new FocusEvent("focusin", { bubbles: true }));
    expect(arrows("wmActive")).toEqual(["4"]);
  });

  it("moves, and stays there when the scenario loads again", () => {
    const { x, y } = view();
    drag(host, 30, 20);
    pointer(host, "pointermove", 900, 900);
    expect(view().x).toBeCloseTo(x + 30);
    expect(view().y).toBeCloseTo(y + 20);

    show(scenarioOf("Started"));
    expect(view().x).toBeCloseTo(x + 30);

    show(scenarioOf("Started", "other"));
    expect(view().x).toBe(x);
  });

  it("fits again with a new size, but not after the user moved", async () => {
    const resize = async (width: number) => {
      host.style.width = width + "px";
      await new Promise(resolve => setTimeout(resolve, 60));
      fixture.detectChanges();
    };
    const { x } = view();
    await resize(420);
    expect(view().x).not.toBe(x);

    drag(host, 30, 0);
    const moved = view().x;
    await resize(400);
    expect(view().x).toBe(moved);
  });

  it("shows all of a small diagram with Fit, also where the user moved a card", () => {
    host.style.width = host.style.height = "1500px";
    drag(card("C"), 700, 0);
    click("Fit");

    const area = host.getBoundingClientRect();
    host.querySelectorAll(".wmNode, .wmLabel").forEach(element => {
      const box = element.getBoundingClientRect();
      expect(box.left).toBeGreaterThan(area.left);
      expect(box.right).toBeLessThan(area.right);
    });
  });

  it("zooms with two fingers, the wheel, the buttons and the keys", () => {
    const { scale } = view();
    pointer(host, "pointerdown", 100, 100, 1);
    pointer(host, "pointerdown", 200, 100, 2);
    pointer(host, "pointermove", 250, 100, 2);
    expect(view().scale).toBeCloseTo(scale * 1.5);
    pointer(host, "pointerup", 0, 0, 1);
    pointer(host, "pointerup", 0, 0, 2);

    click("Fit");
    expect(view().scale).toBe(scale);
    click("Zoom out");
    expect(view().scale).toBeCloseTo(scale / 1.25);

    fire(host, new KeyboardEvent("keydown", { key: "0" }));
    expect(view().scale).toBe(scale);
    fire(host, new WheelEvent("wheel", { deltaY: 150, ctrlKey: true }));
    expect(view().scale).toBeCloseTo(scale * Math.exp(-0.5));
  });

  it("moves with the wheel and the keys", () => {
    const { x, y } = view();
    fire(host, new WheelEvent("wheel", { deltaX: 5, deltaY: 7 }));
    fire(host, new KeyboardEvent("keydown", { key: "ArrowRight" }));

    expect(view().x).toBeCloseTo(x - 45);
    expect(view().y).toBeCloseTo(y - 7);
  });

  it("moves a state with its arrows, and keeps it there", () => {
    const path = () => host.querySelector(".wmEdge")!.getAttribute("d");
    const left = () => parseFloat(card("B").style.left);
    const [oldPath, oldLeft, oldView] = [path(), left(), view()];
    const moved = oldLeft + 50 / oldView.scale;
    drag(card("B"), 50, 0);

    expect(left()).toBeCloseTo(moved);
    expect(path()).not.toBe(oldPath);
    expect(view()).toEqual(oldView);

    show(scenarioOf("B"));
    expect(left()).toBeCloseTo(moved);

    show(scenarioOf("Started", "other"));
    expect(left()).toBeCloseTo(oldLeft);
  });

  it("moves a focused link into view", () => {
    drag(host, 2000, 0);
    link("6").focus();
    fixture.detectChanges();

    expect(host.scrollLeft).toBe(0);
    const [box, area] = [link("6").getBoundingClientRect(), host.getBoundingClientRect()];
    expect(box.left).toBeGreaterThanOrEqual(area.left);
    expect(box.right).toBeLessThanOrEqual(area.right);
  });

  it("asks for another state", () => {
    const states: string[] = [];
    fixture.componentInstance.stateChange.subscribe(state => states.push(state));
    host.querySelector<HTMLInputElement>("input[aria-label='B']")!.click();

    expect(states).toEqual(["B"]);
  });
});
