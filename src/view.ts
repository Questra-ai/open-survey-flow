/** What a viewer needs besides the graph: the graph without what respondents never see, and which elements read which. */
import type { FlowEdge, FlowGraph, FlowNode, FlowRead, FlowReadUse } from './contracts.js';

/**
 * The graph without its calculated values. Respondents never see them, and a survey can hold dozens, so each is taken
 * out of the line and what led to it leads on to what follows.
 */
export function withoutCalculations(graph: FlowGraph): FlowGraph {
  const hidden = new Set(graph.nodes.filter((node) => node.kind === 'calculation').map((node) => node.id));
  if (hidden.size === 0) return graph;
  const onward = new Map(
    graph.edges.filter((edge) => hidden.has(edge.source)).map((edge) => [edge.source, edge.target]),
  );
  const landing = (id: string): string | undefined => {
    let target: string | undefined = id;
    while (target !== undefined && hidden.has(target)) target = onward.get(target);
    return target;
  };
  const edges: FlowEdge[] = [];
  for (const edge of graph.edges) {
    const target = hidden.has(edge.source) ? undefined : landing(edge.target);
    if (target !== undefined) edges.push(target === edge.target ? edge : { ...edge, target });
  }
  return { ...graph, nodes: graph.nodes.filter((node) => !hidden.has(node.id)), edges };
}

/** One element another one reads, or is read by, and the node it is on. */
export type FlowLink = { name: string; node: FlowNode | undefined; uses: FlowReadUse[] };

/** Which node holds each element, and who reads whom, for the whole survey. */
export function linksOf(graph: FlowGraph) {
  const holder = new Map<string, FlowNode>();
  for (const node of graph.nodes) for (const name of node.names) if (!holder.has(name)) holder.set(name, node);
  const readers = new Map<string, FlowLink[]>();
  for (const node of graph.nodes) {
    for (const read of node.reads) {
      const links = readers.get(read.name) ?? [];
      links.push({ name: node.names[0] ?? node.title, node, uses: read.uses });
      readers.set(read.name, links);
    }
  }
  const merged = (links: FlowLink[]): FlowLink[] => {
    const byKey = new Map<string, FlowLink>();
    for (const link of links) {
      const key = link.node?.id ?? link.name;
      const known = byKey.get(key);
      byKey.set(key, known ? { ...known, uses: [...new Set([...known.uses, ...link.uses])] } : link);
    }
    return [...byKey.values()];
  };
  return {
    uses: (node: FlowNode): FlowLink[] =>
      node.reads.map((read: FlowRead) => ({ name: read.name, node: holder.get(read.name), uses: read.uses })),
    usedBy: (node: FlowNode): FlowLink[] =>
      merged(node.names.flatMap((name) => readers.get(name) ?? [])).filter((link) => link.node?.id !== node.id),
  };
}
export type FlowLinks = ReturnType<typeof linksOf>;
