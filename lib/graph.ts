import type { Graph, GraphEdge, GraphNode } from "./types";

export interface GraphIndex {
  byId: Map<string, GraphNode>;
  callers: Map<string, GraphEdge[]>; // callee_id → incoming edges
  callees: Map<string, GraphEdge[]>; // caller_id → outgoing edges
  unresolvedByName: Map<string, GraphEdge[]>; // last segment of the written call → unresolved edges
}

export interface Affected {
  node: GraphNode;
  depth: number; // 1 = direct caller
  viaLikely: boolean; // reached only through at least one "likely" edge
}

export interface BlastRadius {
  affected: Affected[];
  skippedUnresolved: GraphEdge[]; // unresolved calls whose name matches a node in the radius: possible callers we can't confirm
}

export function lastSegment(calleeId: string): string {
  const written = calleeId.startsWith("?::") ? calleeId.slice(3) : calleeId.split("::")[1] ?? calleeId;
  const m = written.match(/([A-Za-z_][A-Za-z0-9_]*)\s*$/);
  return m ? m[1] : written;
}

export function buildIndex(g: Graph): GraphIndex {
  const byId = new Map(g.nodes.map((n) => [n.id, n]));
  const callers = new Map<string, GraphEdge[]>();
  const callees = new Map<string, GraphEdge[]>();
  const unresolvedByName = new Map<string, GraphEdge[]>();
  for (const e of g.edges) {
    (callers.get(e.callee_id) ?? callers.set(e.callee_id, []).get(e.callee_id)!).push(e);
    (callees.get(e.caller_id) ?? callees.set(e.caller_id, []).get(e.caller_id)!).push(e);
    if (e.confidence === "unresolved") {
      const k = lastSegment(e.callee_id);
      (unresolvedByName.get(k) ?? unresolvedByName.set(k, []).get(k)!).push(e);
    }
  }
  return { byId, callers, callees, unresolvedByName };
}

/** Transitive callers of `id` via BFS over exact/likely edges, each with its shortest depth. */
export function blastRadius(idx: GraphIndex, id: string): BlastRadius {
  const seen = new Map<string, Affected>();
  const skipped = new Set<GraphEdge>();
  let frontier: { id: string; viaLikely: boolean }[] = [{ id, viaLikely: false }];
  let depth = 0;
  const visit = (nid: string) => {
    const n = idx.byId.get(nid);
    if (n && n.kind !== "module") for (const e of idx.unresolvedByName.get(n.name) ?? []) skipped.add(e);
  };
  visit(id);
  while (frontier.length) {
    depth++;
    const next: { id: string; viaLikely: boolean }[] = [];
    for (const cur of frontier) {
      for (const e of idx.callers.get(cur.id) ?? []) {
        if (e.confidence === "unresolved") continue;
        const c = e.caller_id;
        if (c === id || seen.has(c)) continue;
        const node = idx.byId.get(c);
        if (!node) continue;
        const viaLikely = cur.viaLikely || e.confidence === "likely";
        seen.set(c, { node, depth, viaLikely });
        next.push({ id: c, viaLikely });
        visit(c);
      }
    }
    frontier = next;
  }
  return { affected: [...seen.values()], skippedUnresolved: [...skipped] };
}

export function groupByFile<T extends { node: GraphNode }>(items: T[]): [string, T[]][] {
  const m = new Map<string, T[]>();
  for (const it of items) (m.get(it.node.file) ?? m.set(it.node.file, []).get(it.node.file)!).push(it);
  return [...m.entries()].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
}
