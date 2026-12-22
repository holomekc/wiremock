import { Scenario } from "./scenario";

const mapping = (uuid: string, requiredScenarioState?: string, newScenarioState?: string) =>
  ({ uuid, request: { method: "GET", url: "/" + uuid }, response: {}, requiredScenarioState, newScenarioState }) as any;

const scenario = (name: string, mappings: any[], state = "Started") =>
  new Scenario().deserialize({
    id: name,
    name,
    state,
    mappings,
    possibleStates: [
      ...new Set(mappings.flatMap(m => [m.requiredScenarioState, m.newScenarioState]).filter(Boolean)),
    ].reverse(),
  } as any);

describe("Scenario", () => {
  it("is identified by its name", () => {
    expect(scenario("Käufe & a/b", [mapping("1", "Started")]).getId()).toBe("Käufe & a/b");
  });

  it("counts one and many", () => {
    expect(scenario("a", [mapping("1", "Started", "B")]).getSubtitle()).toBe("1 mapping, 2 states");
    expect(scenario("a", [mapping("1", "Started"), mapping("2", "Started")]).getSubtitle()).toBe("2 mappings, 1 state");
  });

  it("shows name and current state in the list", () => {
    expect(scenario("a", [mapping("1", "Started", "B")], "B").getSummary()).toEqual({ text: "a", note: "B" });
  });

  it("orders the states by the way through the scenario", () => {
    const mappings = [
      mapping("1", "Paid", "Shipped"),
      mapping("2", "Started", "Paid"),
      mapping("3", undefined, "Lost"),
    ];

    expect(scenario("a", mappings).states).toEqual(["Started", "Paid", "Shipped", "Lost"]);
  });

  it("has the current state even if no mapping names it", () => {
    expect(scenario("a", [mapping("1", undefined, "B")]).states).toEqual(["Started", "B"]);
  });

  it("tells what each mapping does", () => {
    const { transitions } = scenario("a", [
      mapping("1", "Started", "B"),
      mapping("2", "B"),
      mapping("3", undefined, "B"),
    ]);

    expect(transitions.map(({ from, to }) => [from, to])).toEqual([
      ["Started", "B"],
      ["B", "B"],
      [undefined, "B"],
    ]);
  });
});
