/** The answer options an element offers, as far as the OSL alone settles them. */
import {
  expandChoiceSource,
  Expressions,
  flattenChoices,
  type ChoiceEntriesSource,
  type ChoiceEntry,
  type ChoiceSourceRegistry,
  type Program,
} from '@questra-ai/osl/core';
import { elementsOf } from './program.js';

/** One option, taken out of any group it is in. */
export type Choice = {
  value: string | number | boolean;
  label: string;
  /** The condition it is offered under. */
  when?: string | undefined;
  /** Picking it ends the survey, with the outcome if it names one. */
  terminate?: boolean | undefined;
  terminateOutcome?: string | undefined;
  /** It keeps its place when the list is reordered. */
  locked?: boolean | undefined;
};
/** A `choices`, `rows` or `columns` field: a written list or an expression. */
export type ChoiceSource = ChoiceEntriesSource | readonly { value: string | number | boolean; label: string }[];

/** Reads the options behind a field, or gives null when they cannot be written out. */
export type ChoicesOf = (source: ChoiceSource | undefined, program: Program) => Choice[] | null;

const registries = new WeakMap<Program, ChoiceSourceRegistry>();
function registryOf(program: Program): ChoiceSourceRegistry {
  const known = registries.get(program);
  if (known) return known;
  const elements = [...elementsOf(program).values()];
  const of = (...kinds: string[]) =>
    new Map(elements.filter(({ kind }) => kinds.includes(kind)).map(({ name, resource }) => [name, resource as never]));
  const registry: ChoiceSourceRegistry = {
    choiceLists: of('choiceList'),
    choiceInputs: of('radio', 'checkbox', 'rank'),
    choiceVars: new Map(
      elements
        .filter(({ kind, resource }) => kind === 'var' && 'choices' in resource && resource.choices !== undefined)
        .map(({ name, resource }) => [name, resource as never]),
    ),
    grids: of('radioGrid', 'checkboxGrid', 'numberGrid', 'textGrid'),
    varResources: of('var'),
  };
  registries.set(program, registry);
  return registry;
}

function choice(raw: unknown): Choice {
  const { value, label, when, terminate, locked } = raw as {
    value: string | number | boolean;
    label: string;
    when?: unknown;
    terminate?: unknown;
    locked?: unknown;
  };
  const outcome =
    typeof terminate === 'object' && terminate !== null ? (terminate as { outcome?: unknown }).outcome : undefined;
  return {
    value,
    label,
    ...(typeof when === 'string' ? { when } : {}),
    ...(terminate !== undefined && terminate !== false ? { terminate: true } : {}),
    ...(typeof outcome === 'string' ? { terminateOutcome: outcome } : {}),
    ...(locked === true ? { locked: true } : {}),
  };
}
const written = (entries: readonly unknown[]): Choice[] => flattenChoices(entries as ChoiceEntry[]).map(choice);

/**
 * The options in the order they are written, or null when they depend on something the OSL does not write out. An
 * option carried forward from an earlier answer comes with the condition it is offered under.
 */
export function choicesOf(source: ChoiceSource | undefined, program: Program): Choice[] | null {
  return read(source, program, new Set());
}

function read(source: ChoiceSource | undefined, program: Program, reading: ReadonlySet<string>): Choice[] | null {
  if (source === undefined) return null;
  if (!('kind' in source)) return source.map(choice);
  if (source.kind === 'static') return written(source.choices);
  // A list that is written in terms of itself never comes to an end.
  if (reading.has(source.expression)) return null;
  const registry = registryOf(program);
  const expanded = expandChoiceSource(source, registry);
  if (expanded.kind === 'insert') {
    const list = registry.choiceLists.get(expanded.listName);
    return list ? written(list.choices as readonly unknown[]) : null;
  }
  if (expanded.kind === 'static') {
    const choices = written(expanded.choices);
    return choices.some(({ when }) => when !== undefined && readsLostField(when)) ? null : choices;
  }
  return ofQuestion(source.expression, program, new Set([...reading, source.expression]));
}

/** `Q1.choices`, `Q1.shown` or `Q1.selected`, of a question whose own list takes more than one step to work out. */
function ofQuestion(expression: string, program: Program, reading: ReadonlySet<string>): Choice[] | null {
  const parsed = Expressions.parseExpression(expression);
  if (!parsed.ok || parsed.node.t !== 'member' || parsed.node.computed || parsed.node.obj.t !== 'ident') return null;
  const {
    prop,
    obj: { name },
  } = parsed.node;
  const element = elementsOf(program).get(name);
  if (!element) return null;
  const fields = element.resource as unknown as Record<string, ChoiceSource | undefined>;
  if (prop === 'rows' || prop === 'columns') return read(fields[prop], program, reading);
  if (!['radio', 'checkbox', 'rank'].includes(element.kind) || !['choices', 'shown', 'selected'].includes(prop))
    return null;
  const choices = read(fields.choices, program, reading);
  if (!choices || prop !== 'selected') return choices;
  return choices.map((each) => {
    const value = JSON.stringify(each.value);
    const picked = element.kind === 'radio' ? `${name}.value == ${value}` : `contains(${name}.value, ${value})`;
    return { ...each, when: each.when ? `(${each.when}) && (${picked})` : picked };
  });
}

/**
 * Expanding a list keeps each entry's value and label. A condition on another field of the entry then reads that field
 * of a record without it, as in `{ value: 1, label: "A" }.brand`, and says nothing about who sees the option.
 */
function readsLostField(when: string): boolean {
  if (!/\}\s*[.[]/.test(when)) return false;
  const parsed = Expressions.parseExpression(when);
  const lost = (value: unknown): boolean => {
    if (value === null || typeof value !== 'object') return false;
    const node = value as Expressions.Node;
    if (node.t === 'member' && node.obj.t === 'obj' && !node.obj.entries.some(([key]) => key === node.prop))
      return true;
    return Object.values(value).some(lost);
  };
  return parsed.ok && lost(parsed.node);
}
