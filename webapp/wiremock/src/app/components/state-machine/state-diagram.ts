import dagre from "dagre";
import { Scenario } from "../../model/wiremock/scenario";
import { ItemSummary } from "../../model/wiremock/item-summary";

export interface Point {
  x: number;
  y: number;
}

/** x and y are the centre. */
export interface DiagramNode extends Point {
  key: string;
  /** Undefined: stands for every state. */
  state?: string;
}

/** An arrow with its mapping. x and y are the centre of the label. */
export interface DiagramEdge extends Point {
  id: string;
  from: DiagramNode;
  to: DiagramNode;
  stub: ItemSummary;
  points: Point[];
  path: string;
}

export interface Diagram {
  nodes: DiagramNode[];
  edges: DiagramEdge[];
  width: number;
  height: number;
}

export const NODE = { width: 210, height: 56 };
export const LABEL = { width: 210, height: 44 };

const MARGIN = 20;
/** Distance of the labels of arrows that share a way. */
const LANE = LABEL.height + 6;

const keyOf = (state?: string) => (state === undefined ? "any" : "state:" + state);

export const diagramOf = (scenario: Scenario): Diagram => {
  const graph = new dagre.graphlib.Graph({ multigraph: true });
  graph.setGraph({ rankdir: "TB", nodesep: 40, edgesep: 24, ranksep: 40, marginx: MARGIN, marginy: MARGIN });

  const transitions = scenario.transitions;
  const states: (string | undefined)[] = scenario.states;
  if (transitions.some(transition => transition.from === undefined)) {
    states.push(undefined);
  }
  states.forEach(state => graph.setNode(keyOf(state), { ...NODE }));
  transitions.forEach(({ from, to, mapping }) =>
    graph.setEdge(keyOf(from), keyOf(to), { ...LABEL, labelpos: "c" }, mapping.uuid)
  );
  dagre.layout(graph);

  const nodes = states.map((state): DiagramNode => {
    const { x, y } = graph.node(keyOf(state));
    return { key: keyOf(state), state, x, y };
  });
  const byKey = new Map(nodes.map(node => [node.key, node]));
  const edges = transitions.map(({ from, to, mapping }): DiagramEdge => {
    const { x, y, points } = graph.edge({ v: keyOf(from), w: keyOf(to), name: mapping.uuid });
    return {
      id: mapping.uuid,
      from: byKey.get(keyOf(from))!,
      to: byKey.get(keyOf(to))!,
      stub: mapping.getSummary(),
      x,
      y,
      points,
      path: smooth(points),
    };
  });
  const { width = 0, height = 0 } = graph.graph();
  return { nodes, edges, width, height };
};

/** Moves a state. Its arrows go straight to the new place, as the way of the layout does not fit any more. */
export const moveNode = (diagram: Diagram, node: DiagramNode, dx: number, dy: number) => {
  node.x += dx;
  node.y += dy;
  const lanes = new Map<string, DiagramEdge[]>();
  for (const edge of diagram.edges) {
    if (edge.from !== node && edge.to !== node) {
      continue;
    }
    if (edge.from === edge.to) {
      edge.points = edge.points.map(point => ({ x: point.x + dx, y: point.y + dy }));
      edge.x += dx;
      edge.y += dy;
      edge.path = smooth(edge.points);
      continue;
    }
    const lane = [edge.from.key, edge.to.key].sort().join("\n");
    lanes.set(lane, [...(lanes.get(lane) ?? []), edge]);
  }
  lanes.forEach(edges =>
    edges.forEach((edge, index) => {
      edge.x = (edge.from.x + edge.to.x) / 2;
      edge.y = (edge.from.y + edge.to.y) / 2 + (index - (edges.length - 1) / 2) * LANE;
      edge.points = [border(edge.from, edge), { x: edge.x, y: edge.y }, border(edge.to, edge)];
      edge.path = smooth(edge.points);
    })
  );
};

/** Where the way from the centre of a state to the point leaves the state. */
const border = (node: Point, to: Point): Point => {
  const dx = to.x - node.x;
  const dy = to.y - node.y;
  const part = Math.min(1, 1 / Math.max(Math.abs(dx) / (NODE.width / 2), Math.abs(dy) / (NODE.height / 2), 0.001));
  return { x: node.x + dx * part, y: node.y + dy * part };
};

/** A line with round corners at the points between start and end. */
const smooth = (points: Point[]): string => {
  const at = ({ x, y }: Point) => `${Math.round(x)} ${Math.round(y)}`;
  const middle = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const last = points.length - 1;
  const curves = points
    .slice(1, last)
    .map((point, i) => `Q${at(point)} ${at(i + 2 === last ? points[last] : middle(point, points[i + 2]))}`);
  return `M${at(points[0])}` + (curves.length > 0 ? curves.join("") : `L${at(points[last])}`);
};
