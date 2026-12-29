/**
 * What differs between two flow graphs of one survey, and one drawing of both.
 *
 * Questions are matched by name, which their data is stored under. Tools that write OSL often number everything else by
 * its place (`stop`, `stop_2`), so screen-outs, skips, messages, screens and conditions are matched by what they do
 * first and by name last: a new one near the top does not make every later one look changed.
 */
import type {
  FlowCondition,
  FlowEdge,
  FlowElement,
  FlowGraph,
  FlowNode,
  FlowOption,
  FlowSettings,
} from './contracts.js';

export type FlowStatus = 'added' | 'removed' | 'changed' | 'moved';
/** One difference. Without `before` and `after`, it is in something the graph does not show in full. */
export type FlowDifference = { what: string; before?: string; after?: string };
export type FlowElementChange = { status: FlowStatus; differences: FlowDifference[] };
export type FlowStepChange = FlowElementChange & {
  /** On a screen: its questions that differ, by name. */
  elements: Map<string, FlowElementChange>;
  /** On a screen: the questions it no longer has and the survey does not have elsewhere. */
  gone: FlowElement[];
};
/** One line of the list of changes. `id` is the step to open for it. */
export type FlowChangeItem = FlowElementChange & {
  key: string;
  id: string;
  name: string;
  title: string;
  node: FlowNode;
};
export type FlowChanges = {
  /** Every step that differs, by its id in the drawing `drawChanges` makes. */
  steps: Map<string, FlowStepChange>;
  /** In the order respondents meet them. */
  items: FlowChangeItem[];
  /** The earlier graph's removed steps as drawn, by the id they had there. */
  removed: Map<string, FlowNode>;
  /** What each of the earlier graph's other steps, and its loops and random blocks, is now. */
  now: Map<string, string>;
  regions: Map<string, string>;
};

const REMOVED = 'was:';
/** Whether a step or a line of the drawing is only in the earlier graph. */
export const isRemoved = (id: string): boolean => id.startsWith(REMOVED);

type Key<T> = (item: T) => string | undefined;
/** Pairs two lists by the first key that agrees, one key at a time. Items with the same key pair in order. */
function paired<T>(before: readonly T[], after: readonly T[], ...keys: Key<T>[]): Map<T, T> {
  const pairs = new Map<T, T>();
  const taken = new Set<T>();
  for (const key of keys) {
    const waiting = new Map<string, T[]>();
    for (const item of before) {
      const at = pairs.has(item) ? undefined : key(item);
      if (at !== undefined) waiting.set(at, [...(waiting.get(at) ?? []), item]);
    }
    for (const item of after) {
      const at = taken.has(item) ? undefined : key(item);
      const match = at === undefined ? undefined : waiting.get(at)?.shift();
      if (match === undefined) continue;
      pairs.set(match, item);
      taken.add(item);
    }
  }
  return pairs;
}

/** The fewest items to call moved: those outside the longest run that kept its order. `positions` are the earlier ones. */
function outOfOrder(positions: readonly number[]): Set<number> {
  const ends: number[] = [];
  const previous = positions.map(() => -1);
  positions.forEach((position, index) => {
    let [low, high] = [0, ends.length];
    while (low < high) {
      const middle = (low + high) >> 1;
      if (positions[ends[middle]!]! < position) low = middle + 1;
      else high = middle;
    }
    if (low > 0) previous[index] = ends[low - 1]!;
    ends[low] = index;
  });
  const moved = new Set(positions.keys());
  for (let at = ends.at(-1) ?? -1; at !== -1; at = previous[at]!) moved.delete(at);
  return moved;
}

/** The setting each OSL field is part of, and what has already said so where the graph shows it. */
const FIELDS: Record<string, string | string[]> = {
  prompt: 'Wording',
  content: 'Wording',
  text: 'Wording',
  instructions: 'Instructions',
  choices: ['Options', 'Order of the options'],
  columns: ['Options', 'Order of the options'],
  items: ['Options', 'Order of the options'],
  rows: ['Rows', 'Order of the rows'],
  profiles: 'Options',
  set: 'Options',
  attributes: 'Options',
  order: 'Order of the options',
  columnOrder: 'Order of the options',
  rowOrder: 'Order of the rows',
  autoSet: ['Automatic answer', 'Answered automatically when'],
  expression: 'Worked out from',
  over: 'Repeats over',
  from: 'Chosen from',
  cells: 'Cells',
  method: 'How it is chosen',
  count: 'How many',
  balanceOn: 'Balanced on',
  period: 'Counts start over',
  validation: 'Answer rules',
  confirmation: 'Confirmation message',
  messages: 'Error messages',
  default: 'Starting answer',
  disabled: 'Read-only setting',
  optional: 'Whether it can be left blank',
  placeholder: 'Placeholder text',
  optOut: 'Opt-out answer',
  minLength: 'Answer limits',
  maxLength: 'Answer limits',
  min: 'Answer limits',
  max: 'Answer limits',
  minEntries: 'Answer limits',
  maxEntries: 'Answer limits',
  columnMin: 'Answer limits',
  columnMax: 'Answer limits',
  maxSeconds: 'Answer limits',
  rowSum: 'Required totals',
  columnSum: 'Required totals',
  format: 'Answer format',
  pattern: 'Answer format',
  integer: 'Answer format',
  precision: 'Answer format',
  prefix: 'Text beside the answer',
  suffix: 'Text beside the answer',
  minSeconds: 'Minimum time',
  allowBack: 'Back button',
  progressBar: 'Progress bar',
  locale: 'Language',
  defaultOutcomes: 'Default endings',
};
const DECLARATIONS: Record<string, string> = {
  choiceList: 'Answer list',
  param: 'Incoming value',
  table: 'Reference table',
  group: 'Back button in',
};

/** Collects the differences between two versions of one thing. */
function differences() {
  const found: FlowDifference[] = [];
  const said = new Set<string>();
  const say = (about: string, difference: FlowDifference) => {
    said.add(about);
    found.push(difference);
  };
  return {
    found,
    say,
    text(what: string, before: string | undefined, after: string | undefined, none = 'None') {
      if (before !== after) say(what, { what, before: before || none, after: after || none });
    },
    condition(what: string, before: FlowCondition | undefined, after: FlowCondition | undefined, none = 'Always') {
      if (keyOf(before) === keyOf(after)) return;
      const [was, is] = [before?.text ?? none, after?.text ?? none];
      const [code, codeNow] = [before?.expression ?? none, after?.expression ?? none];
      say(
        what,
        was !== is
          ? { what, before: was, after: is }
          : code !== codeNow
            ? { what, before: code, after: codeNow }
            : { what },
      );
    },
    /** Whatever else differs, by name only. */
    settings(before: FlowSettings = {}, after: FlowSettings = {}) {
      for (const field of new Set([...Object.keys(before), ...Object.keys(after)])) {
        if (before[field] === after[field]) continue;
        const [kind, name] = field.split(':');
        if (name !== undefined) {
          const what = `${DECLARATIONS[kind!] ?? 'Hidden element'} ${name}`;
          say(what, { what: field in before ? (field in after ? what : `${what} removed`) : `${what} added` });
          continue;
        }
        const about = [
          FIELDS[field] ??
            field
              .replace(/([A-Z])/g, (letter) => ` ${letter.toLowerCase()}`)
              .replace(/^./, (letter) => letter.toUpperCase()),
        ].flat();
        if (!about.some((each) => said.has(each))) say(about[0]!, { what: about[0]! });
      }
    },
    list(one: 'Option' | 'Row', before: readonly FlowOption[], after: readonly FlowOption[]) {
      const about = `${one}s`;
      const pairs = paired(
        before,
        after,
        (option) => `${option.value}\n${option.label}`,
        (option) => option.label,
        (option) => option.value,
      );
      const was = new Map([...pairs].map(([old, now]) => [now, old]));
      const yes = (value: boolean | undefined) => (value ? 'Yes' : 'No');
      for (const option of before)
        if (!pairs.has(option)) say(about, { what: `${one} removed`, before: `${option.value} ${option.label}` });
      for (const option of after) {
        const old = was.get(option);
        if (!old) {
          say(about, { what: `${one} added`, after: `${option.value} ${option.label}` });
          continue;
        }
        const named = `${one} “${option.label}”`;
        if (old.label !== option.label)
          say(about, { what: `${one} ${option.value}`, before: old.label, after: option.label });
        if (old.value !== option.value) say(about, { what: `${named}: code`, before: old.value, after: option.value });
        if (keyOf(old.when) !== keyOf(option.when))
          say(about, {
            what: `${named}: shown when`,
            before: old.when?.text ?? 'Always',
            after: option.when?.text ?? 'Always',
          });
        if (!old.ends !== !option.ends)
          say(about, { what: `${named}: ends the survey`, before: yes(old.ends), after: yes(option.ends) });
        if (!old.fixed !== !option.fixed)
          say(about, { what: `${named}: stays in place`, before: yes(old.fixed), after: yes(option.fixed) });
      }
      const kept = after.flatMap((option) => (was.has(option) ? [before.indexOf(was.get(option)!)] : []));
      if (outOfOrder(kept).size) say(about, { what: `${about} are written in a different order` });
    },
  };
}
type Differences = ReturnType<typeof differences>;

/** A condition's meaning, whatever its spacing. */
const keyOf = (condition: FlowCondition | undefined): string | undefined =>
  condition && (condition.digest ?? condition.expression.replace(/\s+/g, ''));

const isMessage = (element: FlowElement) => element.kind === 'display';
/** A question without its name. */
const contentOf = ({ kind, title, settings }: FlowElement) =>
  title ? JSON.stringify([kind, title, Object.entries(settings ?? {}).sort()]) : undefined;

/** Steps whose name is part of the survey's data, unlike the number an importer gives a screen-out. */
const NAMED = new Set<FlowNode['kind']>(['quota', 'calculation', 'assignment']);
/** Steps that can be somewhere else in the survey by themselves. The others follow what they belong to. */
const PLACED = new Set<FlowNode['kind']>(['terminate', 'skip', 'quota', 'mark', 'calculation', 'assignment', 'loop']);

function compareElements(before: FlowElement, after: FlowElement): FlowDifference[] {
  const all = differences();
  if (!isMessage(after)) all.text('Name', before.name, after.name);
  all.text('Type', before.type, after.type);
  all.text('Wording', before.title, after.title);
  all.condition('Shown when', before.condition, after.condition);
  if (before.type === after.type) {
    for (const [one, was, is] of [
      ['Row', before.rows, after.rows],
      ['Option', before.options, after.options],
    ] as const) {
      if (was && is) all.list(one, was, is);
      else if (was || is)
        all.text(
          `${one}s`,
          was ? `${was.length} written out` : 'Worked out from earlier answers',
          is ? `${is.length} written out` : 'Worked out from earlier answers',
        );
    }
  }
  all.text('Order of the options', before.optionOrder, after.optionOrder, 'as written');
  all.text('Order of the rows', before.rowOrder, after.rowOrder, 'as written');
  if (!before.shuffledIn !== !after.shuffledIn)
    all.say('Place on the screen', {
      what: 'Place on the screen',
      before: before.shuffledIn ? 'Random' : 'As written',
      after: after.shuffledIn ? 'Random' : 'As written',
    });
  const [auto, autoNow] = [before.autoAnswer, after.autoAnswer];
  if (auto && autoNow) {
    all.condition('Answered automatically when', auto.condition, autoNow.condition);
    all.text('Automatic answer', auto.answer, autoNow.answer);
  } else if (auto || autoNow) {
    const say = (each: typeof auto) =>
      each ? `${each.answer}, ${each.condition ? `when ${each.condition.text}` : 'always'}` : 'None';
    all.text('Automatic answer', say(auto), say(autoNow));
  }
  all.settings(before.settings, after.settings);
  return all.found;
}

const listed = (values: readonly string[]) => values.join(', ');

function compareSteps(before: FlowNode, after: FlowNode, all: Differences): void {
  if (NAMED.has(after.kind)) all.text('Name', before.names[0], after.names[0]);
  if (after.kind === 'end') {
    all.text('Ending', before.title, after.title);
    all.text(
      'Counted as',
      before.disposition && COUNTED[before.disposition],
      after.disposition && COUNTED[after.disposition],
    );
    all.text('Closing message', before.message, after.message);
    return;
  }
  if (after.kind === 'mark') all.text('Recorded status', before.title, after.title);
  if (!after.elements) all.condition('Condition', before.condition, after.condition, 'Everyone who gets here');
  if (after.fills) all.text('Answer given', before.fills?.answer, after.fills.answer);
  if (after.kind === 'calculation') all.text('Worked out from', before.expression, after.expression);
  if (after.kind === 'loop') all.text('Repeats over', before.expression, after.expression);
  if (after.kind === 'assignment') {
    all.text('Chosen from', before.expression, after.expression);
    all.text(
      'How it is chosen',
      ASSIGNED[before.assigns?.method ?? 'leastFill'],
      ASSIGNED[after.assigns?.method ?? 'leastFill'],
    );
    all.text('How many', String(before.assigns?.count ?? 1), String(after.assigns?.count ?? 1));
    all.text('Balanced on', listed(before.assigns?.balanceOn ?? []), listed(after.assigns?.balanceOn ?? []), 'Nothing');
  }
  if (after.kind === 'quota') {
    all.text(
      'How it is chosen',
      before.leastFill ? LEAST_FULL : EVERY_MATCH,
      after.leastFill ? LEAST_FULL : EVERY_MATCH,
    );
    all.text(
      'Counts start over',
      before.period && `Each ${before.period}`,
      after.period && `Each ${after.period}`,
      'Never',
    );
    const [cells, cellsNow] = [before.cells ?? [], after.cells ?? []];
    const pairs = paired(
      cells,
      cellsNow,
      (cell) => cell.name,
      (cell) => `${keyOf(cell.condition)}\n${cell.limit}`,
      (cell) => keyOf(cell.condition),
    );
    const was = new Map([...pairs].map(([old, now]) => [now, old]));
    for (const cell of cells)
      if (!pairs.has(cell)) all.say('Cells', { what: 'Cell removed', before: `${cell.name}: ${cell.limit}` });
    for (const cell of cellsNow) {
      const old = was.get(cell);
      if (!old) {
        all.say('Cells', { what: 'Cell added', after: `${cell.name}: ${cell.limit}` });
        continue;
      }
      if (old.name !== cell.name)
        all.say('Cells', { what: `Cell ${cell.name}: name`, before: old.name, after: cell.name });
      if (old.limit !== cell.limit)
        all.say('Cells', { what: `Cell ${cell.name}: limit`, before: old.limit, after: cell.limit });
      if (keyOf(old.condition) !== keyOf(cell.condition))
        all.say('Cells', { what: `Cell ${cell.name}: counts`, before: old.condition.text, after: cell.condition.text });
    }
  }
  all.settings(before.settings, after.settings);
}
const COUNTED = { complete: 'Completed', screenOut: 'Screened out', overQuota: 'Quota full' } as const;
const ASSIGNED = { leastFill: 'Those given least so far', random: 'At random' } as const;
const LEAST_FULL = 'The least full matching cell';
const EVERY_MATCH = 'Every matching cell';

/** A step without its name or place. */
const doing = ({ kind, condition, expression, disposition, fills, cells, assigns, settings }: FlowNode) =>
  JSON.stringify([kind, keyOf(condition), expression, disposition, fills, cells, assigns, settings]);

type Place = { node: FlowNode; element?: FlowElement };
/** Everything with a place of its own, in order. */
const placesOf = (graph: FlowGraph): Place[] =>
  graph.nodes.flatMap((node): Place[] =>
    node.elements ? node.elements.map((element) => ({ node, element })) : PLACED.has(node.kind) ? [{ node }] : [],
  );

export function compareFlows(before: FlowGraph, after: FlowGraph): FlowChanges {
  const places = placesOf(before);
  const placesNow = placesOf(after);
  const questions = paired(
    places.filter(({ element }) => element),
    placesNow.filter(({ element }) => element),
    ({ element }) => (isMessage(element!) ? `${element!.name}\n${contentOf(element!)}` : element!.name),
    ({ element }) => contentOf(element!),
    ({ element }) => element!.name,
  );
  const was = new Map([...questions].map(([old, now]) => [now, old]));

  /** Earlier step to later step, for those that are the same one. */
  const same = new Map<FlowNode, FlowNode>();
  const samed = new Map<FlowNode, FlowNode>();
  const match = (old: FlowNode, now: FlowNode) => {
    same.set(old, now);
    samed.set(now, old);
  };
  // Two screens are the same one when they share the most questions.
  const shared = new Map<FlowNode, Map<FlowNode, number>>();
  for (const [{ node: old }, { node: now }] of questions)
    shared.set(old, (shared.get(old) ?? new Map<FlowNode, number>()).set(now, (shared.get(old)?.get(now) ?? 0) + 1));
  const overlaps = [...shared].flatMap(([old, counts]) => [...counts].map(([now, count]) => ({ old, now, count })));
  for (const { old, now } of overlaps.sort((a, b) => b.count - a.count))
    if (!same.has(old) && !samed.has(now)) match(old, now);

  const others = (graph: FlowGraph) =>
    graph.nodes.filter(({ kind, elements }) => !elements && kind !== 'end' && kind !== 'repeat');
  for (const [old, now] of paired(
    others(before),
    others(after),
    (node) => (NAMED.has(node.kind) ? `${node.kind}\n${node.id}` : `${node.id}\n${doing(node)}`),
    doing,
    (node) => `${node.kind}\n${node.id}`,
  ))
    match(old, now);
  // An ending and a loop's last step belong to the step in front of them.
  const byId = (graph: FlowGraph) => new Map(graph.nodes.map((node) => [node.id, node]));
  const [nodes, nodesNow] = [byId(before), byId(after)];
  const endings = (graph: FlowGraph) => {
    const kinds = byId(graph);
    const from = new Map<string, FlowNode[]>();
    for (const { source, target } of graph.edges)
      if (target !== 'complete:' && kinds.get(target)?.kind === 'end')
        from.set(source, [...(from.get(source) ?? []), kinds.get(target)!]);
    return from;
  };
  const [ends, endsNow] = [endings(before), endings(after)];
  for (const [old, now] of [...same]) {
    const part = ({ id }: FlowNode) => id.slice(id.indexOf(':end'));
    for (const [end, endNow] of paired(
      ends.get(old.id) ?? [],
      endsNow.get(now.id) ?? [],
      (node) => `${part(node)}\n${node.title}`,
      part,
      () => '',
    ))
      match(end, endNow);
    if (now.kind === 'loop' && nodes.has(`${old.id}:next`) && nodesNow.has(`${now.id}:next`))
      match(nodes.get(`${old.id}:next`)!, nodesNow.get(`${now.id}:next`)!);
  }
  if (nodes.has('complete:') && nodesNow.has('complete:')) match(nodes.get('complete:')!, nodesNow.get('complete:')!);

  const guards = (all: Map<string, FlowNode>, node: FlowNode) => node.within.flatMap((id) => all.get(id) ?? []);
  const behind = (all: Map<string, FlowNode>, node: FlowNode, branch: FlowNode) =>
    guards(all, node).some(({ condition }) => keyOf(condition) === keyOf(branch.condition));
  /** Two branches with one condition where there was one, or the other way round, change nothing when all behind them stayed so. */
  const redundant = (
    branch: FlowNode,
    here: Map<string, FlowNode>,
    there: Map<string, FlowNode>,
    pairs: Map<FlowNode, FlowNode>,
  ) => {
    const kept = [...here.values()].flatMap((node) =>
      node.within.includes(branch.id) && node.kind !== 'end' ? (pairs.get(node) ?? []) : [],
    );
    return branch.kind === 'branch' && kept.length > 0 && kept.every((node) => behind(there, node, branch))
      ? kept
      : undefined;
  };

  const found = new Map<FlowNode, Differences>();
  const of = (node: FlowNode) => {
    const known = found.get(node) ?? differences();
    found.set(node, known);
    return known;
  };
  for (const [old, now] of same) compareSteps(old, now, of(now));
  // Where a skip leads is a step, and that step may have been renumbered.
  const landing = (graph: FlowGraph, node: FlowNode) =>
    graph.edges.find(({ source, kind }) => source === node.id && kind === 'yes');
  for (const [old, now] of same) {
    if (now.kind !== 'skip') continue;
    const [to, toNow] = [landing(before, old), landing(after, now)];
    if (to?.label === toNow?.label || (to && toNow && same.get(nodes.get(to.target)!)?.id === toNow.target)) continue;
    const place = (edge: FlowEdge | undefined) => edge?.label?.replace(/^Skip to /, '');
    of(now).text('Skips to', place(to), place(toNow), 'Nowhere');
  }

  // Who sees a step also depends on the branches it is behind. One that is new, gone or changed says so itself.
  const settled = (branch: FlowNode, pairs: Map<FlowNode, FlowNode>) =>
    pairs.has(branch) && keyOf(pairs.get(branch)!.condition) === keyOf(branch.condition);
  for (const [old, now] of same) {
    if (!now.elements && !PLACED.has(now.kind)) continue;
    const lost = guards(nodes, old).some((branch) => settled(branch, same) && !behind(nodesNow, now, branch));
    const gained = guards(nodesNow, now).some((branch) => settled(branch, samed) && !behind(nodes, old, branch));
    const said = (branches: FlowNode[]) => branches.map(({ title }) => title).join(', and ');
    if (lost || gained) of(now).text('Shown when', said(guards(nodes, old)), said(guards(nodesNow, now)), 'Always');
  }

  // Loops and random blocks: a block that is one on both sides says which steps joined or left it.
  const regions = new Map<string, string>();
  const members = (graph: FlowGraph, id: string) =>
    graph.nodes.filter((node) => node.regions.includes(id) && (node.elements || PLACED.has(node.kind)));
  for (const region of before.regions) {
    const stayed = members(before, region.id).flatMap((node) => same.get(node) ?? []);
    const counts = after.regions
      .filter(({ id, kind }) => kind === region.kind && ![...regions.values()].includes(id))
      .map(({ id }) => ({ id, count: stayed.filter((node) => node.regions.includes(id)).length }))
      .filter(({ count }) => count > 0);
    const best = counts.sort((a, b) => b.count - a.count)[0];
    if (best) regions.set(region.id, best.id);
    else if (region.kind === 'random' && stayed[0]) of(stayed[0]).text('Order of this block', 'Random', 'As written');
    if (!best) continue;
    const what = region.kind === 'loop' ? 'Repeats in the loop' : 'In the random-order block';
    for (const [old, now] of same) {
      if (!now.elements && !PLACED.has(now.kind)) continue;
      const [inside, insideNow] = [old.regions.includes(region.id), now.regions.includes(best.id)];
      if (inside !== insideNow) of(now).text(what, inside ? 'Yes' : 'No', insideNow ? 'Yes' : 'No');
    }
  }
  for (const region of after.regions) {
    const first = members(after, region.id).find((node) => samed.has(node));
    if (region.kind === 'random' && first && ![...regions.values()].includes(region.id))
      of(first).text('Order of this block', 'As written', 'Random');
  }

  // Places in the survey, a question's or a step's.
  const kept = placesNow.flatMap((now) => {
    const old = now.element
      ? was.get(now)
      : places.find(({ node, element }) => !element && node === samed.get(now.node));
    return old ? [{ now, old, position: places.indexOf(old) }] : [];
  });
  const moved = new Set([...outOfOrder(kept.map(({ position }) => position))].map((index) => kept[index]!.now));
  const follows = (all: readonly Place[], place: Place) => {
    const previous = all
      .slice(0, all.indexOf(place))
      .filter(({ element }) => element && !isMessage(element))
      .at(-1);
    return previous ? `After ${previous.element!.name}` : 'Before every question';
  };
  const movement = (old: Place, now: Place): FlowDifference => {
    const [from, to] = [follows(places, old), follows(placesNow, now)];
    return from === to ? { what: 'Place in the survey' } : { what: 'Place in the survey', before: from, after: to };
  };
  const onlyMoved = (all: readonly FlowDifference[]) => all.every(({ what }) => what === 'Place in the survey');

  const steps = new Map<string, FlowStepChange>();
  const removed = new Map<string, FlowNode>();
  const now = new Map<string, string>();
  const inPlace = new Map(kept.map((each) => [each.now.element ?? each.now.node, each]));
  for (const node of after.nodes) {
    const old = samed.get(node);
    const all = found.get(node)?.found ?? [];
    const elements = new Map<string, FlowElementChange>();
    if (!old && !node.elements) {
      if (!redundant(node, nodesNow, nodes, samed))
        steps.set(node.id, { status: 'added', differences: [], elements, gone: [] });
      continue;
    }
    for (const element of node.elements ?? []) {
      const place = inPlace.get(element);
      if (!place) {
        elements.set(element.name, { status: 'added', differences: [] });
        continue;
      }
      const each = compareElements(place.old.element!, element);
      if (moved.has(place.now)) each.push(movement(place.old, place.now));
      if (same.get(place.old.node) !== node) {
        const beside = (held: FlowNode, self: FlowElement) => {
          const mates = (held.elements ?? []).filter((other) => other !== self).map((other) => other.name);
          return mates.length ? `With ${listed(mates)}` : 'On its own';
        };
        each.push({ what: 'Screen', before: beside(place.old.node, place.old.element!), after: beside(node, element) });
      }
      if (each.length) elements.set(element.name, { status: onlyMoved(each) ? 'moved' : 'changed', differences: each });
    }
    const place = node.elements ? undefined : inPlace.get(node);
    if (place && moved.has(place.now)) all.push(movement(place.old, place.now));
    const gone =
      old?.elements?.filter((element) => !places.some((each) => each.element === element && questions.has(each))) ?? [];
    const statuses = [...elements.values()].map(({ status }) => status);
    if (
      node.elements?.length === elements.size &&
      statuses.length &&
      statuses.every((status) => status === 'added') &&
      !gone.length
    ) {
      steps.set(node.id, { status: 'added', differences: [], elements, gone });
    } else if (all.length || elements.size || gone.length) {
      const only = onlyMoved(all) && !gone.length && statuses.every((status) => status === 'moved');
      steps.set(node.id, { status: only ? 'moved' : 'changed', differences: all, elements, gone });
    }
  }

  for (const node of before.nodes) {
    const still = same.get(node);
    if (still) {
      now.set(node.id, still.id);
      continue;
    }
    const gone = node.elements?.filter(
      (element) => !places.some((each) => each.element === element && questions.has(each)),
    );
    const elsewhere =
      gone && !gone.length ? places.find((place) => place.node === node && questions.has(place)) : undefined;
    const twin = elsewhere
      ? questions.get(elsewhere)!.node
      : guards(nodesNow, redundant(node, nodes, nodesNow, same)?.[0] ?? node).find(
          (branch) => node.kind === 'branch' && keyOf(branch.condition) === keyOf(node.condition),
        );
    if (twin) {
      now.set(node.id, twin.id);
      continue;
    }
    const id = `${REMOVED}${node.id}`;
    removed.set(node.id, {
      ...node,
      id,
      ...(gone ? { elements: gone } : {}),
      regions: [],
      within: [],
      unreachable: undefined,
    });
    steps.set(id, { status: 'removed', differences: [], elements: new Map(), gone: [] });
  }
  for (const [id, node] of removed)
    node.regions = nodes.get(id)!.regions.flatMap((region) => regions.get(region) ?? []);

  const changes: FlowChanges = { steps, removed, now, regions, items: [] };
  // A condition around only new questions, an automatic answer and an ending go without saying next to what they belong to.
  const source = new Map([
    ...before.edges.map(
      (edge) => [`${REMOVED}${edge.target}`, now.get(edge.source) ?? `${REMOVED}${edge.source}`] as const,
    ),
    ...after.edges.map((edge) => [edge.target, edge.source] as const),
  ]);
  const implied = (node: FlowNode, { status }: FlowStepChange) => {
    if (node.kind === 'repeat' || node.fills || node.id.includes(':landing:')) return true;
    if (status !== 'added' && status !== 'removed') return false;
    if (node.kind === 'end') return steps.has(source.get(node.id) ?? '');
    if (node.kind !== 'branch') return false;
    const [all, pairs, id] =
      status === 'added'
        ? ([nodesNow, samed, node.id] as const)
        : ([nodes, same, node.id.slice(REMOVED.length)] as const);
    return ![...all.values()].some((each) => each.within.includes(id) && each.kind !== 'end' && pairs.has(each));
  };
  for (const node of drawChanges(before, after, changes).nodes) {
    const step = steps.get(node.id);
    if (!step || implied(node, step)) continue;
    const item = (name: string, title: string, { status, differences: each }: FlowElementChange) =>
      changes.items.push({ key: `${node.id}/${name}`, id: node.id, name, title, status, differences: each, node });
    if (!node.elements)
      item(node.names[0] ?? '', node.kind === 'calculation' || node.title === node.names[0] ? '' : node.title, step);
    if (node.elements && step.differences.length)
      item(
        node.elements.length === 1 ? node.elements[0]!.name : '',
        node.elements.length === 1
          ? node.elements[0]!.title
          : `The screen with ${listed(node.elements.map(({ name }) => name))}`,
        step,
      );
    for (const element of node.elements ?? []) {
      const each = step.status === 'removed' ? step : step.elements.get(element.name);
      if (!each) continue;
      const known = changes.items.at(-1);
      // One question on a screen of its own is one line, whichever of the two differs.
      if (known?.key === `${node.id}/${element.name}`) known.differences = [...known.differences, ...each.differences];
      else item(element.name, element.title, each);
    }
    for (const element of step.gone) item(element.name, element.title, { status: 'removed', differences: [] });
  }
  return changes;
}

/**
 * The later graph with the removed steps of the earlier one where they were. Both may leave out their calculated
 * values, if both do. Lines between steps that are still there are the later graph's alone.
 */
export function drawChanges(
  before: FlowGraph,
  after: FlowGraph,
  { removed, now }: Pick<FlowChanges, 'removed' | 'now'>,
): FlowGraph {
  if (!removed.size) return after;
  const later = new Map<string, FlowNode[]>();
  let last = after.nodes[0]?.id ?? '';
  const present = new Set(after.nodes.map(({ id }) => id));
  for (const { id } of before.nodes) {
    const node = removed.get(id);
    if (node) later.set(last, [...(later.get(last) ?? []), node]);
    else if (present.has(now.get(id) ?? '')) last = now.get(id)!;
  }
  const nodes = after.nodes.flatMap((node) => [node, ...(later.get(node.id) ?? [])]);
  const edges = [...after.edges];
  const onward = new Map<string, string[]>();
  const lead = ({ source, target }: FlowEdge) => onward.set(source, [...(onward.get(source) ?? []), target]);
  edges.filter(({ kind }) => kind !== 'repeat').forEach(lead);
  const leads = (from: string, to: string) => {
    const seen = new Set([from]);
    for (const id of seen) for (const next of onward.get(id) ?? []) seen.add(next);
    return seen.has(to);
  };
  for (const edge of before.edges) {
    const ends = [edge.source, edge.target];
    if (!ends.some((id) => removed.has(id)) || (edge.kind === 'repeat' && !ends.every((id) => removed.has(id))))
      continue;
    const [source, target] = ends.map((id) => removed.get(id)?.id ?? now.get(id));
    if (source === undefined || target === undefined) continue;
    // A step that is still there labels its own lines; an old one beside them would say `No` twice.
    const line = {
      ...edge,
      id: `${REMOVED}${edge.id}`,
      source,
      target,
      ...(removed.has(edge.source) ? {} : { label: undefined }),
    };
    // Steps that changed places can make an old line run backwards. The graph only goes down.
    if (edge.kind !== 'repeat') {
      if (leads(target, source)) continue;
      lead(line);
    }
    edges.push(line);
  }
  return { ...after, nodes, edges };
}
