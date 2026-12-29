/** Finding elements in an OSL program. */
import { SKIP_TARGET_KINDS, type Program, type Resource } from '@questra-ai/osl/core';

/** An element with a name, and the page, group or loop it is written in. */
export type NamedElement = { name: string; kind: string; resource: Resource; parent: string | null };

/** The kinds that hold other elements in a `body`. */
const NESTING = new Set(['page', 'group', 'forEach']);

/** Every named element in the order it is written, with those inside pages, groups and loops in their place. */
export function listElements(program: readonly Resource[]): NamedElement[] {
  const elements: NamedElement[] = [];
  const visit = (resources: readonly Resource[], parent: string | null) => {
    for (const resource of resources) {
      const { name, body } = resource as { name?: unknown; body?: Resource[] };
      if (resource.kind === 'metadata' || typeof name !== 'string') continue;
      elements.push({ name, kind: resource.kind, resource, parent });
      if (NESTING.has(resource.kind) && Array.isArray(body)) visit(body, name);
    }
  };
  visit(program, null);
  return elements;
}

const byName = new WeakMap<Program, ReadonlyMap<string, NamedElement>>();
/** The program's elements by name, worked out once for each program. */
export function elementsOf(program: Program): ReadonlyMap<string, NamedElement> {
  const known = byName.get(program) ?? new Map(listElements(program).map((element) => [element.name, element]));
  byName.set(program, known);
  return known;
}

/** Whether respondents see the element. A hidden control and an empty message have no place on a screen. */
export function isShown(resource: Resource): boolean {
  if (!SKIP_TARGET_KINDS.has(resource.kind as never) || resource.kind === 'page') return false;
  if (resource.kind === 'custom') return resource.props?.hidden?.trim() !== 'true';
  if (resource.kind === 'display' && !resource.content.trim()) return Boolean(resource.annotations?.['osl/widget']);
  return true;
}
