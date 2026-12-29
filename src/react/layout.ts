/**
 * Where everything goes. Dagre decides which row and column each step takes. The rest is worked out here: endings sit
 * beside the step that leads to them, so the survey's main line runs straight down; rows are only as far apart as the
 * lines between them need; and lines turn at right angles in the clear bands between rows, each in a lane of its own.
 */
import dagre from '@dagrejs/dagre';
import { isRemoved } from '../changes.js';
import type { FlowEdge, FlowGraph, FlowNode, FlowRegion } from '../contracts.js';

export type Box = { x: number; y: number; width: number; height: number };
type Point = { x: number; y: number };
export type RoutedEdge = FlowEdge & { path: string; labelAt?: Point & { width: number } };
export type FlowLayout = { nodes: Map<string, Box>; edges: RoutedEdge[]; regions: (Box & FlowRegion)[] };

/** How many questions a screen lists before it says how many more there are. */
export const LISTED = 5;
const ROW_GAP = 34;
const LABEL_ROOM = 20;
const LANE = 9;
/** Room for "Yes"; an exit that names the answers behind it gets more. */
const ENDING_GAP = 56;
const LONGEST_ENDING_GAP = 184;
const ENDING_STACK = 10;
const REGION_PADDING = 20;
/** A loop's first step already names it. */
const titleRoom = (region: FlowRegion) => (region.kind === 'loop' ? 0 : 26);

/** Sizes are fixed by kind and content so the layout never waits for the page to measure anything. */
function sizeOf(node: FlowNode): { width: number; height: number } {
  const elements = node.elements?.length ?? 0;
  switch (node.kind) {
    case 'start':
      return { width: 108, height: 40 };
    case 'end':
      return { width: 172, height: node.message ? 54 : 40 };
    case 'screen':
      return {
        width: 272,
        height: elements > 1 ? 38 + 26 * Math.min(elements, LISTED) + (elements > LISTED ? 24 : 0) : 78,
      };
    case 'branch':
      return { width: 256, height: 66 };
    case 'autoAnswer':
      return { width: 256, height: 74 };
    case 'terminate':
      return { width: 240, height: 70 };
    case 'quota':
      return { width: 224, height: 60 };
    case 'skip':
      return { width: 240, height: 66 };
    case 'mark':
    case 'calculation':
    case 'assignment':
    case 'loop':
      return { width: 232, height: 60 };
    case 'repeat':
      return { width: 124, height: 34 };
  }
}

export function layoutFlow(graph: FlowGraph): FlowLayout {
  const sizes = new Map(graph.nodes.map((node) => [node.id, sizeOf(node)]));
  const beside = endingsBeside(graph);
  const aside = new Set([...beside.values()].flat().map((edge) => edge.target));
  const steps = graph.nodes.filter((node) => !aside.has(node.id));
  const down = graph.edges.filter((edge) => edge.kind !== 'repeat' && !aside.has(edge.target));

  const layout = new dagre.graphlib.Graph({ multigraph: true });
  layout.setGraph({ rankdir: 'TB', nodesep: 36, edgesep: 22, ranksep: 60, ranker: 'tight-tree' });
  layout.setDefaultEdgeLabel(() => ({}));
  // Dagre favours what it is given first, so what is no longer in the survey makes way for what is.
  for (const { id } of [...steps].sort((a, b) => Number(isRemoved(a.id)) - Number(isRemoved(b.id)))) {
    const endings = (beside.get(id) ?? []).map((edge) => sizes.get(edge.target)!);
    const { width, height } = sizes.get(id)!;
    // Room on both sides, so the step itself stays on the line.
    const room = endings.length
      ? 2 * (gapFor(beside.get(id)!) + Math.max(...endings.map((ending) => ending.width)))
      : 0;
    layout.setNode(id, { width: width + room, height: Math.max(height, stacked(endings)) });
  }
  const reached = new Set(down.map((edge) => edge.target));
  for (const edge of down)
    layout.setEdge(
      edge.source,
      edge.target,
      { weight: isRemoved(edge.id) ? 0 : edge.kind === 'yes' || edge.kind === 'next' ? 6 : 1 },
      edge.id,
    );
  // What nothing leads to still belongs after what the survey writes before it.
  steps.forEach((node, index) => {
    const before = steps[index - 1];
    if (before && !reached.has(node.id)) layout.setEdge(before.id, node.id, { weight: 1 }, `place:${node.id}`);
  });
  dagre.layout(layout);

  const centre = new Map(steps.map(({ id }) => [id, layout.node(id) as unknown as Box]));
  const rows = [...new Set([...centre.values()].map((box) => Math.round(box.y)))].sort((a, b) => a - b);
  const rowOf = new Map([...centre].map(([id, box]) => [id, rows.indexOf(Math.round(box.y))]));
  const lines = plan(down, {
    centre,
    sizes,
    rowOf,
    passing: (edge, row) =>
      at((layout.edge({ v: edge.source, w: edge.target, name: edge.id }) as { points: Point[] }).points, rows[row]!),
  });

  // Top of each row: under the one before, as far as the lines, their labels and any region's edge between them need.
  const heights = rows.map((_, row) =>
    Math.max(...steps.filter(({ id }) => rowOf.get(id) === row).map(({ id }) => centre.get(id)!.height)),
  );
  const starting = new Map<number, number>();
  const ending = new Map<number, number>();
  for (const region of graph.regions) {
    const inside = steps.filter((node) => node.regions.includes(region.id)).map((node) => rowOf.get(node.id)!);
    if (inside.length === 0) continue;
    const [first, last] = [Math.min(...inside), Math.max(...inside)];
    starting.set(first, (starting.get(first) ?? 0) + REGION_PADDING + titleRoom(region));
    ending.set(last, (ending.get(last) ?? 0) + REGION_PADDING);
  }
  const tops: number[] = [];
  const bands = rows.map((_, row) => {
    const top = (tops[row] = row === 0 ? (starting.get(0) ?? 0) : tops[row]!);
    const lanes = lines.lanes.get(row) ?? 0;
    const label = down.some((edge) => edge.label && rowOf.get(edge.source) === row) ? LABEL_ROOM : 0;
    const from = top + heights[row]! + label + (ending.get(row) ?? 0);
    const turning = lanes > 0 ? 16 + (lanes - 1) * LANE : 0;
    tops[row + 1] = from + ROW_GAP + turning + (starting.get(row + 1) ?? 0);
    return from + ROW_GAP / 2;
  });

  const nodes = new Map<string, Box>();
  for (const { id } of steps) {
    const { width, height } = sizes.get(id)!;
    const row = rowOf.get(id)!;
    nodes.set(id, { x: centre.get(id)!.x - width / 2, y: tops[row]! + (heights[row]! - height) / 2, width, height });
  }
  const edges: RoutedEdge[] = [];
  for (const [id, endings] of beside) {
    const box = nodes.get(id)!;
    const middle = box.y + box.height / 2;
    const gap = gapFor(endings);
    let y = middle - stacked(endings.map((edge) => sizes.get(edge.target)!)) / 2;
    for (const edge of endings) {
      const { width, height } = sizes.get(edge.target)!;
      const target = { x: box.x + box.width + gap, y, width, height };
      nodes.set(edge.target, target);
      y += height + ENDING_STACK;
      const level = target.y + height / 2;
      const right = box.x + box.width;
      edges.push({
        ...edge,
        labelAt: { x: right + gap / 2 + (endings.length > 1 ? 4 : -2), y: level, width: gap - 28 },
        path: drawn([
          { x: right, y: middle },
          { x: right + 14, y: middle },
          { x: right + 14, y: level },
          { x: target.x, y: level },
        ]),
      });
    }
  }
  for (const { edge, start, end, turns } of lines.planned) {
    const [source, target] = [nodes.get(edge.source)!, nodes.get(edge.target)!];
    const points: Point[] = [{ x: start, y: source.y + source.height }];
    let x = start;
    for (const turn of turns) {
      const y = bands[turn.band]! + 8 + turn.lane * LANE;
      points.push({ x, y }, { x: turn.x, y });
      ({ x } = turn);
    }
    points.push({ x: end, y: target.y });
    edges.push({
      ...edge,
      path: drawn(points),
      ...(edge.label ? { labelAt: { x: start, y: source.y + source.height + 13, width: 150 } } : {}),
    });
  }

  const regions = graph.regions.flatMap((region) => {
    const inside = graph.nodes.filter((node) => node.regions.includes(region.id));
    if (inside.length === 0) return [];
    // An outer region leaves room for the ones inside it.
    const depth = Math.max(...inside.map((node) => node.regions.length - node.regions.indexOf(region.id)));
    const boxes = inside.map((node) => nodes.get(node.id)!);
    const side = REGION_PADDING * depth + 2;
    const x = Math.min(...boxes.map((box) => box.x)) - side;
    const y = Math.min(...boxes.map((box) => box.y)) - (REGION_PADDING / 2 + titleRoom(region)) * depth;
    return [
      {
        ...region,
        x,
        y,
        width: Math.max(...boxes.map((box) => box.x + box.width)) + side - x,
        height: Math.max(...boxes.map((box) => box.y + box.height)) + (REGION_PADDING / 2 + 4) * depth - y,
      },
    ];
  });
  const byId = new Map(graph.nodes.map((node) => [node.id, node]));
  for (const edge of graph.edges) {
    if (edge.kind !== 'repeat') continue;
    const [from, to] = [nodes.get(edge.source), nodes.get(edge.target)];
    if (!from || !to) continue;
    const region = regions.find(({ id }) => id === byId.get(edge.source)?.regions.at(-1));
    const side = region ? region.x + REGION_PADDING / 2 : Math.min(from.x, to.x) - REGION_PADDING;
    const [low, high] = [from.y + from.height / 2, to.y + to.height / 2];
    edges.push({
      ...edge,
      label: undefined,
      path: drawn([
        { x: from.x, y: low },
        { x: side, y: low },
        { x: side, y: high },
        { x: to.x, y: high },
      ]),
    });
  }
  return { nodes, edges, regions };
}

const gapFor = (endings: readonly FlowEdge[]) =>
  Math.min(LONGEST_ENDING_GAP, Math.max(ENDING_GAP, ...endings.map((edge) => 40 + (edge.label?.length ?? 0) * 5.5)));
const stacked = (boxes: readonly { height: number }[]) =>
  boxes.reduce((sum, box) => sum + box.height, 0) + ENDING_STACK * Math.max(0, boxes.length - 1);

/** The edges out to an ending that only one step leads to, by that step. */
function endingsBeside(graph: FlowGraph): Map<string, FlowEdge[]> {
  const into = new Map<string, number>();
  for (const edge of graph.edges) into.set(edge.target, (into.get(edge.target) ?? 0) + 1);
  const endings = new Set(
    graph.nodes.filter((node) => node.kind === 'end' && into.get(node.id) === 1).map((node) => node.id),
  );
  const beside = new Map<string, FlowEdge[]>();
  for (const edge of graph.edges) {
    if ((edge.kind === 'yes' || edge.kind === 'exit') && endings.has(edge.target))
      beside.set(edge.source, [...(beside.get(edge.source) ?? []), edge]);
  }
  return beside;
}

/** A move sideways in the band under a row, to `x`. */
type Turn = { band: number; from: number; x: number; target: string; lane: number };

function plan(
  edges: readonly FlowEdge[],
  {
    centre,
    sizes,
    rowOf,
    passing,
  }: {
    centre: Map<string, Box>;
    sizes: Map<string, { width: number }>;
    rowOf: Map<string, number>;
    /** Where dagre kept room for a line in a row it only passes through. */
    passing: (edge: FlowEdge, row: number) => number;
  },
) {
  const next = (edge: FlowEdge, row: number) =>
    row === rowOf.get(edge.target) ? centre.get(edge.target)!.x : passing(edge, row);
  // Lines leave a step side by side, in the order they fan out, and arrive together.
  const start = new Map<string, number>();
  for (const [id, box] of centre) {
    const leaving = edges
      .filter((edge) => edge.source === id)
      .map((edge) => ({ id: edge.id, toward: next(edge, rowOf.get(id)! + 1) }))
      .sort((a, b) => a.toward - b.toward);
    leaving.forEach((edge, index) =>
      start.set(edge.id, box.x + sizes.get(id)!.width * ((index + 1) / (leaving.length + 1) - 0.5)),
    );
    // One that carries straight on leaves from the middle.
    const straight = leaving.find((edge) => Math.abs(edge.toward - box.x) < 1);
    if (straight && leaving.length === 2) {
      const other = leaving.find((edge) => edge !== straight)!;
      start.set(straight.id, box.x);
      start.set(other.id, box.x + (other.toward < box.x ? -0.32 : 0.32) * sizes.get(id)!.width);
    }
  }
  const planned = edges.map((edge) => {
    const turns: Turn[] = [];
    let from = start.get(edge.id)!;
    for (let row = rowOf.get(edge.source)! + 1; row <= rowOf.get(edge.target)!; row += 1) {
      const x = next(edge, row);
      if (Math.abs(x - from) < 1) continue;
      turns.push({ band: row - 1, from, x, target: edge.target, lane: 0 });
      from = x;
    }
    return { edge, start: start.get(edge.id)!, end: centre.get(edge.target)!.x, turns };
  });

  // Lines that would run over each other take separate lanes. Those going to the same place may share one.
  const taken = new Map<number, Turn[][]>();
  const span = (turn: Turn) => [Math.min(turn.from, turn.x) - 6, Math.max(turn.from, turn.x) + 6] as const;
  for (const turn of planned
    .flatMap(({ turns }) => turns)
    .sort((a, b) => Math.abs(a.x - a.from) - Math.abs(b.x - b.from))) {
    const band = taken.get(turn.band) ?? [];
    taken.set(turn.band, band);
    const clear = band.findIndex((lane) =>
      lane.every(
        (other) => other.target === turn.target || span(other)[1] < span(turn)[0] || span(other)[0] > span(turn)[1],
      ),
    );
    turn.lane = clear === -1 ? band.length : clear;
    (band[turn.lane] ??= []).push(turn);
  }
  return { planned, lanes: new Map([...taken].map(([band, lanes]) => [band, lanes.length])) };
}

/** Where a line dagre laid out passes a given height. */
function at(points: readonly Point[], y: number): number {
  const after = points.findIndex((point) => point.y >= y);
  if (after === -1) return points.at(-1)!.x;
  if (after === 0) return points[0]!.x;
  const [a, b] = [points[after - 1]!, points[after]!];
  return b.y === a.y ? b.x : a.x + ((b.x - a.x) * (y - a.y)) / (b.y - a.y);
}

/** An SVG path along the points with its corners rounded. */
function drawn(points: readonly Point[]): string {
  let path = `M${points[0]!.x},${points[0]!.y}`;
  points.slice(1).forEach((corner, index) => {
    const before = points[index]!;
    const after = points[index + 2];
    const into = Math.hypot(corner.x - before.x, corner.y - before.y);
    const out = after ? Math.hypot(after.x - corner.x, after.y - corner.y) : 0;
    const radius = Math.min(8, into / 2, out / 2);
    if (!after || radius < 0.5) {
      path += `L${corner.x},${corner.y}`;
      return;
    }
    const toward = (point: Point, length: number) =>
      `${corner.x + ((point.x - corner.x) * radius) / length},${corner.y + ((point.y - corner.y) * radius) / length}`;
    path += `L${toward(before, into)}Q${corner.x},${corner.y} ${toward(after, out)}`;
  });
  return path;
}
