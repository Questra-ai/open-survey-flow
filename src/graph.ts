/**
 * A survey's flow graph. The elements are taken in the order the OSL writes them, which is the order respondents meet
 * them, and every condition, skip and exit adds a side to that line. The drawing follows OSL's own rules:
 *
 * - a `page`, or a question written outside one, is one screen;
 * - a `when` is a branch in front of what it shows, and consecutive elements shown by one condition share the branch;
 * - an `autoSet` is a step in front of its question, which those it answers for go past;
 * - a `skip` goes to the screen that holds its destination, by way of the conditions of any group it lands inside; `terminate`, a choice that ends the survey and a full
 *   quota lead to an ending;
 * - a loop's last step goes back to its start, and a randomized group is marked rather than drawn in every order.
 */
import { Expressions, resolveEnding, type Program, type Resource } from '@questra-ai/osl/core';
import { choicesOf, type ChoicesOf } from './choices.js';
import type { FlowDisposition, FlowEdge, FlowElement, FlowGraph, FlowNode, FlowRead, FlowRegion } from './contracts.js';
import { digestOf, readerFor, settingsOf, written } from './elements.js';
import { elementsOf, isShown, listElements } from './program.js';
import { plain } from './words.js';

/** An edge that has left its node and waits for whatever comes next. */
type Loose = Pick<FlowEdge, 'source' | 'kind' | 'label'>;
type Fields = { name: string; when?: string; body?: Resource[]; autoSet?: { when: string; value: string } };
/** A condition whose inside is being drawn. `past` collects those a skip brought here whom it leaves out. */
type Open = { id: string; when: string; owners: Resource[]; past: Loose[] };
/** A skip on its way, with the conditions its respondents have already met. */
type Jump = Loose & { met: readonly Open[] };
/** One element of a screen, the condition it is shown by there, and the randomized group it is in. */
type Held = { resource: Resource; when: string | undefined; shuffledIn?: string };

const ENDINGS: Record<FlowDisposition, string> = {
  complete: 'Completed',
  screenOut: 'Screened out',
  overQuota: 'Quota full',
};
/** Elements that hold a place on the respondent's path. The rest are declarations and are only read. */
const POSITIONED = new Set(['page', 'group', 'forEach', 'skip', 'terminate', 'quota', 'mark', 'var', 'pick']);
/** Elements whose `when` a branch in front of them shows. The others say their condition on their own node. */
const OWN_CONDITION = new Set(['skip', 'terminate', 'quota', 'var', 'pick']);

/** Elements the graph shows through others: by what they hold, where they lead or how the survey ends. */
const PLACES = new Set(['metadata', 'page', 'skip', 'outcome']);

const fieldsOf = (resource: Resource): Fields => resource as unknown as Fields;
const conditionOf = (resource: Resource): string | undefined => {
  const when = fieldsOf(resource).when?.trim();
  return when === undefined || when === 'true' ? undefined : when;
};
const both = (outer: string | undefined, inner: string | undefined) =>
  outer && inner ? `${group(outer)} && ${group(inner)}` : (outer ?? inner);
const group = (expression: string) =>
  expression.includes('||') || expression.includes('?') ? `(${expression})` : expression;

/** For a host that knows more about its surveys than the OSL says. */
export type SurveyFlowOptions = {
  /** The options behind a `choices`, `rows` or `columns` field. Return null for a list that cannot be written out. */
  choicesOf?: ChoicesOf;
  /** Whether respondents see an element. Those they do not see have no step of their own. */
  isShown?: (resource: Resource) => boolean;
};

/** The survey's flow graph. The program is not changed. */
export function surveyFlow(program: Program, options: SurveyFlowOptions = {}): FlowGraph {
  const read = readerFor(program, options.choicesOf ?? choicesOf);
  const parents = elementsOf(program);
  const presented = options.isShown ?? isShown;

  const nodes: FlowNode[] = [];
  const edges: FlowEdge[] = [];
  const regions: FlowRegion[] = [];
  /** Skips on their way to a later element, by that element's name. */
  const jumps = new Map<string, Jump[]>();
  const inside: string[] = [];
  const open: Open[] = [];

  function add(
    node: Omit<FlowNode, 'regions' | 'within' | 'reads' | 'names'> & { names?: string[]; reads?: FlowRead[] },
    from: readonly Loose[],
  ): string {
    nodes.push({ names: [], reads: [], ...node, regions: [...inside], within: open.map((condition) => condition.id) });
    for (const loose of from) edges.push({ id: `e${edges.length}`, ...loose, target: node.id });
    return node.id;
  }

  function end(id: string, exit: Parameters<typeof resolveEnding>[1], from: Loose): void {
    let disposition: FlowDisposition = 'screenOut';
    let message: string | undefined;
    let name: string | undefined;
    try {
      const ending = resolveEnding(program, exit as never) as ReturnType<typeof resolveEnding> | undefined;
      if (ending) ({ disposition, message, outcome: name } = ending);
    } catch {
      // An outcome the program does not declare: the ending is still an ending.
    }
    const declared = name === undefined ? undefined : parents.get(name)?.resource;
    const label = declared?.kind === 'outcome' ? declared.label : undefined;
    add(
      {
        id,
        kind: 'end',
        title: label || ENDINGS[disposition],
        disposition,
        ...(message ? { message: plain(message) } : {}),
      },
      [from],
    );
  }

  /** The names a skip may give for this position: its own, on a page every element of it, and on a group what it opens with. */
  function namesOf(resource: Resource): string[] {
    const { name, body = [] } = fieldsOf(resource);
    if (resource.kind === 'page') return [name, ...listElements(body).map((element) => element.name)];
    const first = resource.kind === 'group' ? body.find(({ kind }) => kind !== 'var') : undefined;
    return first ? [name, ...namesOf(first)] : [name];
  }
  /**
   * The skips that arrive at this position. One that comes from outside a group with a condition meets that condition
   * first: the group still hides its elements from those it leaves out.
   */
  function landing(resource: Resource): Loose[] {
    const arrived = namesOf(resource).flatMap((name) => {
      const jumped = jumps.get(name) ?? [];
      jumps.delete(name);
      return jumped;
    });
    const joining = (depth: number): Loose[] =>
      arrived.flatMap(({ met, ...loose }) => {
        const missing = open.findIndex((condition, index) => met[index] !== condition);
        return (missing === -1 ? open.length : missing) === depth ? [loose] : [];
      });
    let through: Loose[] = [];
    open.forEach(({ when, owners, past }, depth) => {
      const from = [...through, ...joining(depth)];
      if (!from.length) return;
      const [yes, no] = fork(`${fieldsOf(resource).name}:landing:${depth}`, when, from, owners);
      through = yes;
      past.push(...no);
    });
    return [...through, ...joining(open.length)];
  }

  /** The two sides of a condition. */
  function fork(id: string, when: string, from: Loose[], owners: Resource[]): [yes: Loose[], no: Loose[]] {
    const condition = read.condition(when)!;
    const at = add({ id, kind: 'branch', title: condition.text, condition, reads: readsOf(when, owners) }, from);
    return [
      when === 'false' ? [] : [{ source: at, kind: 'yes', label: 'Yes' }],
      [{ source: at, kind: 'no', label: 'No' }],
    ];
  }
  /** A branch in front of `inner`: those the condition holds for go through it, and everyone else goes past. */
  function branch(
    id: string,
    when: string,
    from: Loose[],
    inner: (from: Loose[]) => Loose[],
    owners: Resource[],
  ): Loose[] {
    const [yes, no] = fork(id, when, from, owners);
    const condition: Open = { id, when, owners, past: [] };
    open.push(condition);
    const through = inner(yes);
    open.pop();
    return [...through, ...condition.past, ...no];
  }
  const readsOf = (when: string, owners: Resource[]): FlowRead[] => {
    const names = Expressions.referencedRootIdentifiers(when);
    const own = new Set(owners.map((owner) => fieldsOf(owner).name));
    return [...names].flatMap((name) => {
      const element = parents.get(name);
      return element && !own.has(name) ? [{ name, kind: element.kind, uses: ['condition' as const] }] : [];
    });
  };

  function sequence(resources: readonly Resource[], from: Loose[]): Loose[] {
    let loose = from;
    for (let i = 0; i < resources.length; i++) {
      const resource = resources[i]!;
      if (resource.kind === 'metadata') continue;
      loose = [...loose, ...landing(resource)];
      if (!POSITIONED.has(resource.kind) && !presented(resource)) continue;
      const when = OWN_CONDITION.has(resource.kind) ? undefined : conditionOf(resource);
      if (when === undefined) {
        loose = place(resource, loose);
        continue;
      }
      // Elements in a row with one condition share its branch, unless a skip lands on a later one.
      const run: Resource[] = [resource];
      while (i + 1 < resources.length) {
        const next = resources[i + 1]!;
        if (
          !(POSITIONED.has(next.kind) || presented(next)) ||
          OWN_CONDITION.has(next.kind) ||
          conditionOf(next) !== when ||
          namesOf(next).some((name) => jumps.has(name))
        )
          break;
        run.push(next);
        i++;
      }
      loose = branch(
        `${fieldsOf(resource).name}:when`,
        when,
        loose,
        (start) => run.reduce((at, each) => place(each, at), start),
        run,
      );
    }
    return loose;
  }

  /** The elements of one screen in order, each with the conditions of the groups it is in. */
  function onScreen(body: readonly Resource[], outer?: string, shuffledIn?: string): Held[] {
    return body.flatMap((resource): Held[] => {
      const when = both(outer, conditionOf(resource));
      if (resource.kind !== 'group') return [{ resource, when, ...(shuffledIn ? { shuffledIn } : {}) }];
      const { name, body: inner = [] } = fieldsOf(resource);
      return onScreen(inner, when, resource.randomize && inner.length > 1 ? name : shuffledIn);
    });
  }

  function screen(id: string, title: string, held: Held[], from: Loose[], page?: Resource): Loose[] {
    let loose = from;
    for (const { resource } of held) if (resource.kind === 'var') loose = place(resource, loose);
    const shown = held.filter(({ resource }) => presented(resource));
    if (!shown.length) return loose;
    const elements: FlowElement[] = shown.map(({ resource, when, shuffledIn }) => ({
      ...read.element(resource, read.condition(when)),
      ...(shuffledIn ? { shuffledIn } : {}),
    }));
    // A screen of one question is not shown to those it is answered for. With more on it, the question says so itself.
    const [only, ...others] = shown;
    const auto = others.length ? undefined : elements[0]!.autoAnswer;
    const past: Loose[] = [];
    if (auto?.condition) {
      const { autoSet } = fieldsOf(only!.resource);
      const when = both(only!.when, autoSet!.when)!;
      const condition = read.condition(when)!;
      const filled = add(
        {
          id: `${id}:auto`,
          kind: 'autoAnswer',
          title: condition.text,
          condition,
          fills: { name: elements[0]!.name, answer: auto.answer },
          reads: readsOf(when, [only!.resource]),
        },
        loose,
      );
      past.push({ source: filled, kind: 'yes', label: 'Yes' });
      loose = [{ source: filled, kind: 'no', label: 'No' }];
    }
    const always = elements.every(({ autoAnswer }) => autoAnswer && !autoAnswer.condition);
    const at = add(
      {
        id,
        kind: always ? 'autoAnswer' : 'screen',
        title: always ? 'Everyone' : title,
        elements,
        names: [...new Set([id, ...elements.map((element) => element.name)])],
        reads: merged(elements.flatMap((element) => element.reads)).filter(
          ({ name }) => !elements.some((element) => element.name === name),
        ),
        ...(page ? settingsOf(page) : {}),
      },
      loose,
    );
    for (const { resource } of shown) {
      for (const [outcome, picks] of read.exits(resource)) {
        const label =
          picks.length > 2 ? `${picks.slice(0, 2).join(', ')} or ${picks.length - 2} more` : picks.join(' or ');
        end(
          `${fieldsOf(resource).name}:end${outcome === null ? '' : `:${outcome}`}`,
          outcome === null ? {} : { outcome },
          { source: at, kind: 'exit', label },
        );
      }
    }
    return [{ source: at, kind: 'next' }, ...past];
  }

  function region(kind: FlowRegion['kind'], name: string, title: string, inner: () => Loose[]): Loose[] {
    regions.push({ id: name, kind, title });
    inside.push(name);
    const loose = inner();
    inside.pop();
    return loose;
  }

  /** Puts one element on the path, its own `when` already dealt with. */
  function place(resource: Resource, from: Loose[]): Loose[] {
    const { name, body = [] } = fieldsOf(resource);
    switch (resource.kind) {
      case 'page':
        return screen(name, name, onScreen(body), from, resource);
      case 'group':
        return resource.randomize
          ? region('random', name, 'Shown in random order', () => sequence(body, from))
          : sequence(body, from);
      case 'forEach': {
        const reads = read.reads(resource);
        const title = `Repeats for ${reads.length ? `each item from ${reads.map((each) => each.name).join(', ')}` : 'each item of a list'}`;
        return region('loop', name, title, () => {
          const start = add(
            {
              id: name,
              kind: 'loop',
              title,
              names: [name],
              expression: written(resource.over),
              reads,
              ...settingsOf(resource),
            },
            from,
          );
          const again = add(
            { id: `${name}:next`, kind: 'repeat', title: 'Next item' },
            sequence(body, [{ source: start, kind: 'next' }]),
          );
          edges.push({ id: `e${edges.length}`, source: again, target: start, kind: 'repeat', label: 'Repeat' });
          return [{ source: again, kind: 'next', label: 'After the last item' }];
        });
      }
      case 'skip': {
        const when = conditionOf(resource);
        // The verifier refuses a skip to nowhere; drawn, it changes nothing.
        if (!parents.has(resource.to)) return from;
        const leave = (loose: Loose[]) =>
          jumps.set(resource.to, [
            ...(jumps.get(resource.to) ?? []),
            ...loose.map((each) => ({ ...each, met: [...open] })),
          ]);
        if (when === undefined) {
          leave(from);
          return [];
        }
        const condition = read.condition(when)!;
        const at = add(
          { id: name, kind: 'skip', title: condition.text, names: [name], condition, reads: read.reads(resource) },
          from,
        );
        if (when !== 'false') leave([{ source: at, kind: 'yes', label: `Skip to ${resource.to}` }]);
        return [{ source: at, kind: 'no', label: 'No' }];
      }
      case 'terminate': {
        const when = conditionOf(resource);
        const condition = read.condition(when);
        const at = add(
          {
            id: name,
            kind: 'terminate',
            title: condition?.text ?? 'Everyone who gets here',
            names: [name],
            ...(condition ? { condition } : {}),
            reads: read.reads(resource).filter(({ kind }) => kind !== 'outcome'),
          },
          from,
        );
        if (when !== 'false')
          end(`${name}:end`, resource, { source: at, kind: 'exit', ...(when ? { label: 'Yes' } : {}) });
        return when === undefined ? [] : [{ source: at, kind: 'no', label: 'No' }];
      }
      case 'quota': {
        const condition = read.condition(conditionOf(resource));
        const at = add(
          {
            id: name,
            kind: 'quota',
            title: name,
            names: [name],
            ...(condition ? { condition } : {}),
            cells: resource.cells.map((cell) => ({
              name: cell.name,
              condition: read.condition(cell.when) ?? { text: 'Everyone', expression: written(cell.when) },
              limit: typeof cell.limit === 'number' ? String(cell.limit) : `${cell.limit.percent}% of ${cell.limit.of}`,
            })),
            ...(resource.method === 'leastFill' ? { leastFill: true } : {}),
            ...(resource.period ? { period: resource.period } : {}),
            reads: read.reads(resource).filter(({ kind }) => kind !== 'outcome'),
            ...settingsOf(resource),
          },
          from,
        );
        if (resource.outcome !== undefined) end(`${name}:end`, resource, { source: at, kind: 'exit', label: 'Full' });
        return [{ source: at, kind: 'next' }];
      }
      case 'mark': {
        let disposition: FlowDisposition | undefined;
        try {
          disposition = resolveEnding(program, { outcome: resource.outcome }).disposition;
        } catch {
          // Undeclared outcome: the mark is drawn without its status.
        }
        const at = add(
          {
            id: name,
            kind: 'mark',
            names: [name],
            title: disposition ? `Counted as ${ENDINGS[disposition].toLowerCase()}` : 'Status recorded',
            ...(disposition ? { disposition } : {}),
          },
          from,
        );
        return [{ source: at, kind: 'next' }];
      }
      case 'var': {
        const at = add(
          {
            id: name,
            kind: 'calculation',
            title: 'Calculated value',
            names: [name],
            expression: written(resource.expression),
            reads: read.reads(resource),
            ...settingsOf(resource),
          },
          from,
        );
        return [{ source: at, kind: 'next' }];
      }
      case 'pick': {
        const condition = read.condition(conditionOf(resource));
        const at = add(
          {
            id: name,
            kind: 'assignment',
            title: 'Assigned to the respondent',
            names: [name],
            ...(condition ? { condition } : {}),
            expression: written(resource.from),
            assigns: {
              method: resource.method ?? 'leastFill',
              count: resource.count ?? 1,
              balanceOn: (resource.balanceOn ?? []).map(read.category),
            },
            reads: read.reads(resource),
            ...settingsOf(resource),
          },
          from,
        );
        return [{ source: at, kind: 'next' }];
      }
      default:
        return screen(name, name, [{ resource, when: undefined }], from);
    }
  }

  add({ id: 'start:', kind: 'start', title: 'Start' }, []);
  const last = sequence(program, [{ source: 'start:', kind: 'next' }]);
  if (last.length) end('complete:', { outcome: 'complete' }, last[0]!);
  for (const loose of last.slice(1)) edges.push({ id: `e${edges.length}`, ...loose, target: 'complete:' });

  // What no step stands for still belongs to the survey: its own settings, its answer lists, what panels send with the link.
  const drawn = new Set([...nodes.flatMap(({ names }) => names), ...regions.map(({ id }) => id)]);
  const metadata = program.find(({ kind }) => kind === 'metadata');
  nodes[0]!.settings = {
    ...(metadata ? settingsOf(metadata).settings : {}),
    ...Object.fromEntries(
      [...parents.values()].flatMap(({ name, resource }) => {
        if (resource.kind === 'group')
          return resource.allowBack === undefined ? [] : [[`group:${name}`, String(resource.allowBack)]];
        return drawn.has(name) || PLACES.has(resource.kind) ? [] : [[`${resource.kind}:${name}`, digestOf(resource)]];
      }),
    ),
  };

  const onward = new Map<string, string[]>();
  for (const { source, target } of edges) onward.set(source, [...(onward.get(source) ?? []), target]);
  const reached = new Set(['start:']);
  for (const id of reached) for (const target of onward.get(id) ?? []) reached.add(target);
  return { nodes: nodes.map((node) => (reached.has(node.id) ? node : { ...node, unreachable: true })), edges, regions };
}

function merged(reads: readonly FlowRead[]): FlowRead[] {
  const byName = new Map<string, FlowRead>();
  for (const each of reads) {
    const known = byName.get(each.name);
    byName.set(each.name, known ? { ...known, uses: [...new Set([...known.uses, ...each.uses])] } : each);
  }
  return [...byName.values()];
}
