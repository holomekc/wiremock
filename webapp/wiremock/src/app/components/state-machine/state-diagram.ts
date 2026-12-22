import dagre from "dagre";
import { Scenario } from "../../model/wiremock/scenario";
import { ItemSummary } from "../../model/wiremock/item-summary";

export interface Point {
  x: number;
  y: number;
}

/** x and y are the centre. */
export interface Box extends Point {
  width: number;
  height: number;
}

/** A mapping, shown as a link. */
export interface MappingLink {
  id: string;
  stub: ItemSummary;
}

/** The card of a state. */
export interface DiagramNode extends Box {
  key: string;
  /** Undefined: stands for every state. */
  state?: string;
  /** Mappings that keep the state. */
  links: MappingLink[];
}

/** An arrow with all mappings that lead from one state to another. The box is its label. */
export interface DiagramEdge extends Box {
  id: string;
  from: DiagramNode;
  to: DiagramNode;
  links: MappingLink[];
  path: string;
}

export interface Diagram {
  nodes: DiagramNode[];
  edges: DiagramEdge[];
  bounds: Box;
}

/** Where dagre puts everything, before the user moves a card. */
export interface Layout {
  nodes: DiagramNode[];
  edges: LayoutEdge[];
  /** Height of the highest card or label in a row, by their common y. */
  rows: Map<number, number>;
}

interface LayoutEdge extends Box {
  id: string;
  from: string;
  to: string;
  links: MappingLink[];
  /** The points between the cards. */
  way: Point[];
}

/** Sizes in px, used by the layout and the styles. */
export const SIZE = { card: 240, title: 40, link: 36 };

const LABEL_MAX = 240;
const LABEL_PADDING = 26;
/** Widest usual character. The label only takes the space its text really needs. */
const CHARACTER = 7.2;
const CARD_FRAME = 2;
const LIST_FRAME = 7;

/** Between two rows of cards, without the labels. A card with many arrows needs more to spread them. */
const GAP = { min: 72, max: 160, perArrow: 10 };
/** An arrow starts and ends with a straight piece, so that its head points at the card. */
const STUB = 10;
const HEAD = { length: 8, width: 5 };
/** Distance of arrows on a card, and to its corner. */
const DOCK = 24;
const CORNER = 12;
const LANE = 16;

const keyOf = (state?: string) => (state === undefined ? "any" : "state:" + state);

export const layoutOf = (scenario: Scenario): Layout => {
  const kept = new Map<string, MappingLink[]>();
  const ways = new Map<string, { from: string; to: string; links: MappingLink[] }>();
  for (const { from, to, mapping } of scenario.transitions) {
    const link = { id: mapping.uuid, stub: mapping.getSummary() };
    const [v, w] = [keyOf(from), keyOf(to)];
    if (v === w) {
      kept.set(v, [...(kept.get(v) ?? []), link]);
    } else {
      const id = v + "\n" + w;
      ways.set(id, { from: v, to: w, links: [...(ways.get(id)?.links ?? []), link] });
    }
  }
  const states: (string | undefined)[] = scenario.states;
  if (scenario.transitions.some(transition => transition.from === undefined)) {
    states.push(undefined);
  }

  const ends = [...ways.values()].flatMap(({ from, to }) => [from, to]);
  const busiest = Math.max(0, ...states.map(state => ends.filter(key => key === keyOf(state)).length));
  const ranksep = Math.min(GAP.max, Math.max(GAP.min, busiest * GAP.perArrow));

  const graph = new dagre.graphlib.Graph();
  graph.setGraph({ rankdir: "TB", nodesep: 40, edgesep: 24, ranksep });
  states.forEach(state => graph.setNode(keyOf(state), cardSize(kept.get(keyOf(state)) ?? [])));
  ways.forEach(({ from, to, links }) => graph.setEdge(from, to, { ...labelSize(links), labelpos: "c" }));
  dagre.layout(graph);

  const nodes = states.map((state): DiagramNode => {
    const key = keyOf(state);
    const { x, y, width, height } = graph.node(key);
    return { key, state, links: kept.get(key) ?? [], x, y, width, height };
  });
  const edges = [...ways].map(([id, way]): LayoutEdge => {
    const { x, y, width, height, points } = graph.edge(way.from, way.to);
    return { ...way, id, x, y, width, height, way: points.slice(1, -1) };
  });
  const rows = new Map<number, number>();
  [...nodes, ...edges].forEach(({ y, height }) => rows.set(y, Math.max(rows.get(y) ?? 0, height)));
  return { nodes, edges, rows };
};

const cardSize = (links: MappingLink[]) => ({
  width: SIZE.card,
  height: CARD_FRAME + SIZE.title + (links.length > 0 ? LIST_FRAME + links.length * SIZE.link : 0),
});

const labelSize = (links: MappingLink[]) => {
  const longest = Math.max(
    ...links.flatMap(({ stub }) => [stub.name?.length ?? 0, `${stub.method ?? "ANY"} ${stub.url}`.length])
  );
  return {
    width: Math.min(LABEL_MAX, Math.round(longest * CHARACTER) + LABEL_PADDING),
    height: CARD_FRAME + links.length * SIZE.link,
  };
};

interface WayPoint extends Point {
  /** How far the arrow may pass beside the point, as it is on a label. */
  slack: number;
}

/**
 * The way of an arrow, always seen as if it goes from top to bottom or back. If it goes sideways, x and y are swapped.
 * The x of start and end is where the arrow would like to dock.
 */
interface Route {
  sideways: boolean;
  /** 1 down, -1 up. */
  direction: number;
  from: Box;
  to: Box;
  start: Point;
  /** Pairs: where the arrow comes to a row and where it leaves it. */
  way: WayPoint[];
  end: Point;
  /** Length of the straight pieces at start and end. */
  leads: [number, number];
}

/** The diagram with the cards the user has moved by the given distance. */
export const diagramOf = (layout: Layout, moved: ReadonlyMap<string, Point> = new Map()): Diagram => {
  const nodes = layout.nodes.map(node => {
    const by = moved.get(node.key);
    return by ? { ...node, x: node.x + by.x, y: node.y + by.y } : node;
  });
  const byKey = new Map(nodes.map(node => [node.key, node]));
  const routed = layout.edges.map(edge => {
    const [from, to] = [byKey.get(edge.from)!, byKey.get(edge.to)!];
    if (!moved.has(edge.from) && !moved.has(edge.to)) {
      return { edge: { ...edge, from, to }, route: layoutRoute(edge, from, to, layout.rows) };
    }
    const wayBack = layout.edges.find(other => other.from === edge.to && other.to === edge.from);
    const route = freeRoute(edge, from, to, wayBack ? Math.sign(edge.x - wayBack.x) : 0);
    return { edge: { ...edge, from, to, ...route.label }, route };
  });
  dock(routed.map(({ route }) => route));

  const edges = routed.map(({ edge: { way, ...edge }, route }): DiagramEdge => ({ ...edge, path: pathOf(route) }));
  const bends = layout.edges.flatMap(edge => edge.way);
  return { nodes, edges, bounds: boundsOf([...nodes, ...edges], bends) };
};

/** Follows the way of the layout, and turns only between the rows, so it does not touch what is beside it. */
const layoutRoute = (edge: LayoutEdge, from: Box, to: Box, rows: Map<number, number>): Route => {
  const direction = Math.sign(to.y - from.y);
  const way = edge.way.flatMap(({ x, y }) =>
    passing({ x, y, width: y === edge.y ? edge.width : 0, height: rows.get(y) ?? 0 }, direction)
  );
  const lead = ({ y, height }: Box) => (rows.get(y)! - height) / 2 + STUB;
  return routeOf(from, to, direction, way, [lead(from), lead(to)]);
};

/**
 * The way of the layout does not fit any more: directly to the other card, on the sides that face each other.
 * An arrow with another one back is beside the middle: -1 before it, 1 after it.
 */
const freeRoute = (edge: Box, from: Box, to: Box, beside: number): Route & { label: Point } => {
  const gap = (distance: number, size: number) => Math.abs(distance) - size / 2;
  const sideways = gap(to.x - from.x, from.width + to.width) > gap(to.y - from.y, from.height + to.height);
  const [{ width, height }, a, b] = sideways ? [edge, from, to].map(swapBox) : [edge, from, to];
  const direction = Math.sign(b.y - a.y) || 1;
  const label = {
    x: (a.x + b.x) / 2 + (beside * (width + LANE)) / 2,
    y: (a.y + b.y + (direction * (a.height - b.height)) / 2) / 2,
  };
  const way = passing({ ...label, width, height }, direction);
  return { ...routeOf(a, b, direction, way, [STUB, STUB]), sideways, label: sideways ? swap(label) : label };
};

const passing = ({ x, y, width, height }: Box, direction: number): WayPoint[] => {
  const slack = Math.max(0, width / 2 - CORNER);
  return [
    { x, y: y - (direction * height) / 2, slack },
    { x, y: y + (direction * height) / 2, slack },
  ];
};

const routeOf = (from: Box, to: Box, direction: number, way: WayPoint[], leads: [number, number]): Route => ({
  sideways: false,
  direction,
  from,
  to,
  start: { x: way[0].x, y: from.y + (direction * from.height) / 2 },
  way,
  end: { x: way.at(-1)!.x, y: to.y - (direction * to.height) / 2 },
  leads,
});

/** Gives every arrow an own place on the side of its cards, as near as possible to where it goes. */
const dock = (routes: Route[]) => {
  const sides = new Map<string, { card: Box; ends: Point[] }>();
  for (const { sideways, from, to, start, end } of routes) {
    for (const [card, point] of [
      [from, start],
      [to, end],
    ] as const) {
      const key = [sideways, card.x, point.y].join(" ");
      sides.set(key, { card, ends: [...(sides.get(key)?.ends ?? []), point] });
    }
  }
  sides.forEach(({ card, ends }) => {
    const room = card.width / 2 - Math.min(DOCK, card.width / 4);
    const step = Math.min(DOCK, (2 * room) / Math.max(1, ends.length - 1));
    let free = card.x - room;
    ends
      .sort((a, b) => a.x - b.x)
      .forEach((end, i) => {
        end.x = Math.max(free, Math.min(end.x, card.x + room - (ends.length - 1 - i) * step));
        free = end.x + step;
      });
  });
};

const pathOf = ({ sideways, direction, start, way, end, leads }: Route): string => {
  const at = (x: number, y: number) => (sideways ? [y, x] : [x, y]).map(value => Math.round(value * 10) / 10).join(" ");
  const points: Point[] = [
    { x: start.x, y: start.y + direction * leads[0] },
    ...way,
    { x: end.x, y: end.y - direction * leads[1] },
  ];
  way.forEach(({ x, y, slack }, i) => {
    const next = i % 2 === 0 ? points[i] : points[i + 2];
    points[i + 1] = { x: Math.min(x + slack, Math.max(x - slack, next.x)), y };
  });
  const line = points.map(({ x, y }, i) => {
    const last = points[i - 1];
    if (!last || last.x === x) {
      return `L${at(x, y)}`;
    }
    const middle = (last.y + y) / 2;
    return `C${at(last.x, middle)} ${at(x, middle)} ${at(x, y)}`;
  });
  const back = end.y - direction * HEAD.length;
  const head = `M${at(end.x - HEAD.width, back)}L${at(end.x, end.y)}L${at(end.x + HEAD.width, back)}`;
  return `M${at(start.x, start.y)}${line.join("")}L${at(end.x, end.y)}${head}`;
};

const swap = ({ x, y }: Point): Point => ({ x: y, y: x });
const swapBox = (box: Box): Box => ({ ...swap(box), width: box.height, height: box.width });

const boundsOf = (boxes: Box[], points: Point[]): Box => {
  const xs = [...boxes.flatMap(({ x, width }) => [x - width / 2, x + width / 2]), ...points.map(({ x }) => x)];
  const ys = boxes.flatMap(({ y, height }) => [y - height / 2, y + height / 2]);
  const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  return { x: (left + right) / 2, y: (top + bottom) / 2, width: right - left, height: bottom - top };
};
