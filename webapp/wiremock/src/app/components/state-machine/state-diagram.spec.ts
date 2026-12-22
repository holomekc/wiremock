import { Scenario } from "../../model/wiremock/scenario";
import { Box, Diagram, DiagramEdge, diagramOf, layoutOf, Point } from "./state-diagram";

/** From, to, name. An empty from stands for every state, an empty to for unchanged. */
type Row = [string, string, string?];

const LONG = "/api/v2/a-very-long-path/with-many-segments/and-an-id/0815-4711/that-goes-on-and-on";

const scenarioOf = (rows: Row[]) =>
  new Scenario().deserialize({
    id: "s",
    name: "s",
    state: "Started",
    possibleStates: [...new Set(["Started", ...rows.flatMap(([from, to]) => [from, to])])].filter(state => state),
    mappings: rows.map(([from, to, name], i) => ({
      uuid: String(i),
      name,
      requiredScenarioState: from || undefined,
      newScenarioState: to || undefined,
      request: { method: "DELETE", url: i % 3 === 0 ? LONG : "/" + i },
      response: {},
    })),
  } as any);

const layout = (...rows: Row[]) => layoutOf(scenarioOf(rows));
const diagram = (...rows: Row[]) => diagramOf(layout(...rows));

const chain: Row[] = Array.from({ length: 16 }, (_, i): Row => [i === 0 ? "Started" : "S" + i, "S" + (i + 1)]);
const hard: Row[] = [
  ...chain,
  // stay, unevenly many
  ...Array.from({ length: 6 }, (): Row => ["S3", "", "Unchanged"]),
  ["S9", "S9"],
  ["", "", "Always"],
  // several ways, back and forth, skipping states, for every state
  ["Started", "S1", "Another way"],
  ["S1", "Started", "Back"],
  ["S2", "S4"],
  ["S2", "S5", "A mapping with a really long name that nobody can read in one line"],
  ["S2", "S6"],
  ["S6", "S2"],
  ["S16", "Started", "Again"],
  ["S9", "Started"],
  ["", "S5"],
  ["", "Started", "Reset"],
];

const overlap = (a: Box, b: Box) =>
  Math.abs(a.x - b.x) < (a.width + b.width) / 2 && Math.abs(a.y - b.y) < (a.height + b.height) / 2;

/** The way without the head, and the tip of the head. */
const ends = (edge: DiagramEdge): [Point, Point] => {
  const numbers = edge.path.match(/-?[\d.]+/g)!.map(Number);
  return [
    { x: numbers[0], y: numbers[1] },
    { x: numbers.at(-4)!, y: numbers.at(-3)! },
  ];
};

/** Distance to the border of the box, 0 is on it. */
const toBorder = (box: Box, { x, y }: Point) =>
  Math.max(Math.abs(x - box.x) - box.width / 2, Math.abs(y - box.y) - box.height / 2);

const pointsOn = (edge: DiagramEdge): Point[] => {
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", edge.path);
  return Array.from({ length: Math.floor(path.getTotalLength() / 4) }, (_, i) => path.getPointAtLength(i * 4));
};

const node = ({ nodes }: Diagram, state?: string) => nodes.find(n => n.state === state)!;

const expectDocked = ({ edges }: Diagram) => {
  const docks = edges.flatMap(edge => {
    const [start, tip] = ends(edge);
    expect(toBorder(edge.from, start)).withContext(edge.id).toBeCloseTo(0, 0);
    expect(toBorder(edge.to, tip)).withContext(edge.id).toBeCloseTo(0, 0);
    return [start, tip].map(({ x, y }) => `${x} ${y}`);
  });
  expect(new Set(docks).size).toBe(docks.length);
};

describe("diagramOf", () => {
  it("shows mappings that keep the state in its card, without an arrow", () => {
    const d = diagram(["Started", ""], ["Started", "Started"], ["Started", "B"], ["", ""]);

    expect(d.nodes.map(({ state, links }) => [state, links.map(link => link.id)] as const)).toEqual([
      ["Started", ["0", "1"]],
      ["B", []],
      [undefined, ["3"]],
    ]);
    expect(d.edges.map(edge => edge.links.map(link => link.id))).toEqual([["2"]]);
    expect(node(d, "Started").height).toBeGreaterThan(node(d).height);
    expect(node(d).height).toBeGreaterThan(node(d, "B").height);
  });

  it("has one arrow for the mappings from one state to another, and one for the way back", () => {
    const { edges } = diagram(["Started", "B"], ["B", "Started"], ["Started", "B"]);

    expect(edges.map(edge => [edge.from.state, edge.to.state, edge.links.length])).toEqual([
      ["Started", "B", 2],
      ["B", "Started", 1],
    ]);
  });

  it("keeps cards and labels apart, and within the size", () => {
    const { nodes, edges, bounds } = diagram(...hard);
    const boxes = [...nodes, ...edges];

    expect(boxes.length).toBeGreaterThan(40);
    boxes.forEach((a, i) => {
      expect(boxes.slice(i + 1).filter(b => overlap(a, b)).length).toBe(0);
      expect(toBorder(bounds, { x: a.x - a.width / 2, y: a.y - a.height / 2 })).toBeLessThan(0.01);
      expect(toBorder(bounds, { x: a.x + a.width / 2, y: a.y + a.height / 2 })).toBeLessThan(0.01);
    });
  });

  it("docks every arrow at an own place on the border of its cards", () => {
    expectDocked(diagram(...hard));
  });

  it("leads no arrow through a card or the label of another arrow", () => {
    const { nodes, edges } = diagram(...hard);

    for (const edge of edges) {
      const others = [...nodes, ...edges.filter(other => other !== edge)];
      const crossed = others.filter(box => pointsOn(edge).some(point => toBorder(box, point) < -1));
      expect(crossed.map(box => box.x))
        .withContext(edge.id)
        .toEqual([]);
    }
  });

  it("leads the arrow to the top or bottom of its label, not to a side", () => {
    for (const edge of diagram(...hard).edges) {
      const beside = pointsOn(edge).filter(
        ({ x, y }) => Math.abs(y - edge.y) < edge.height / 2 - 1 && Math.abs(x - edge.x) > edge.width / 2
      );
      expect(beside).withContext(edge.id).toEqual([]);
    }
  });

  it("is a straight line between two cards", () => {
    const [start, tip] = ends(diagram(["Started", "B"]).edges[0]);

    expect(start.x).toBe(tip.x);
  });

  it("follows a moved card, on the side that faces the other one", () => {
    const l = layout(["Started", "B"], ["B", "Started"], ["B", "C"]);
    const before = diagramOf(l);
    const moved = diagramOf(l, new Map([["state:B", { x: 700, y: -node(before, "B").y }]]));

    expect(node(moved, "B").x).toBe(node(before, "B").x + 700);
    expect(node(moved, "C")).toEqual(node(before, "C"));
    expectDocked(moved);
    const [there, back] = moved.edges;
    const started = node(moved, "Started");
    expect(ends(there)[0].x).toBeCloseTo(started.x + started.width / 2, 0);
    expect(overlap(there, back)).toBeFalse();
    expect(moved.bounds.width).toBeGreaterThan(before.bounds.width + 300);
    const nudged = diagramOf(l, new Map([["state:B", { x: 1, y: 1 }]]));
    expect(nudged.edges[0].x < nudged.edges[1].x).toBe(before.edges[0].x < before.edges[1].x);
    // the layout is not changed
    expect(diagramOf(l)).toEqual(before);
  });
});
