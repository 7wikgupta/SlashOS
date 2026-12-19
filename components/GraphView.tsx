"use client";

import { useMemo } from "react";
import ReactFlow, { Background, Controls, MiniMap, type Edge, type Node } from "reactflow";
import "reactflow/dist/style.css";
import type { Graph } from "@/lib/types";

const NODE_W = 200;
const NODE_H = 30;
const GAP = 6;
const PAD = 34;
const COL_GAP = 60;
const MAX_COL_H = 1400;

const KIND_COLOR: Record<string, string> = {
  module: "#64748b",
  class: "#7c3aed",
  function: "#2563eb",
  method: "#0891b2",
};

interface Props {
  graph: Graph;
  selectedId: string | null;
  highlight: Set<string>;
  onSelect: (id: string) => void;
}

/** Lays out one group box per file (plus one for unresolved names), packed into columns. */
export default function GraphView({ graph, selectedId, highlight, onSelect }: Props) {
  const { nodes, edges } = useMemo(() => {
    const byFile = new Map<string, typeof graph.nodes>();
    for (const n of graph.nodes) {
      if (!byFile.has(n.file)) byFile.set(n.file, []);
      byFile.get(n.file)!.push(n);
    }
    const unresolved = [...new Set(graph.edges.filter((e) => e.callee_id.startsWith("?::")).map((e) => e.callee_id))];

    const groups: { key: string; label: string; items: { id: string; label: string; color: string; grey?: boolean }[] }[] = [];
    for (const [file, ns] of [...byFile.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
      ns.sort((a, b) => a.line - b.line);
      groups.push({
        key: file,
        label: file,
        items: ns.map((n) => ({
          id: n.id,
          label: n.kind === "module" ? "‹module›" : n.id.split("::")[1],
          color: KIND_COLOR[n.kind] ?? "#334155",
        })),
      });
    }
    if (unresolved.length) {
      groups.push({
        key: "?unresolved",
        label: `unresolved calls (${unresolved.length})`,
        items: unresolved.map((id) => ({ id, label: id.slice(3), color: "#9ca3af", grey: true })),
      });
    }

    const rfNodes: Node[] = [];
    let x = 0;
    let y = 0;
    const colW = NODE_W + 20;
    for (const g of groups) {
      const h = PAD + g.items.length * (NODE_H + GAP) + 10;
      if (y > 0 && y + h > MAX_COL_H) {
        x += colW + COL_GAP;
        y = 0;
      }
      const gid = `group:${g.key}`;
      rfNodes.push({
        id: gid,
        type: "group",
        position: { x, y },
        data: {},
        style: {
          width: NODE_W + 20,
          height: h,
          background: g.key === "?unresolved" ? "rgba(156,163,175,0.08)" : "rgba(37,99,235,0.04)",
          border: "1px solid rgba(100,116,139,0.35)",
          borderRadius: 8,
        },
        selectable: false,
      });
      rfNodes.push({
        id: `label:${g.key}`,
        parentNode: gid,
        position: { x: 8, y: 6 },
        data: { label: g.label },
        draggable: false,
        selectable: false,
        connectable: false,
        style: { border: "none", background: "transparent", padding: 0, width: NODE_W, fontSize: 11, fontWeight: 600, textAlign: "left", color: "#475569", pointerEvents: "none" },
      });
      g.items.forEach((it, i) => {
        const isSel = it.id === selectedId;
        const isHi = highlight.has(it.id);
        rfNodes.push({
          id: it.id,
          parentNode: gid,
          extent: "parent",
          position: { x: 10, y: PAD + i * (NODE_H + GAP) },
          data: { label: it.label },
          sourcePosition: undefined,
          style: {
            width: NODE_W,
            height: NODE_H,
            padding: "4px 8px",
            fontSize: 12,
            textAlign: "left",
            overflow: "hidden",
            whiteSpace: "nowrap",
            textOverflow: "ellipsis",
            borderRadius: 6,
            color: it.grey ? "#6b7280" : "#0f172a",
            background: isSel ? "#fde68a" : isHi ? "#fecaca" : it.grey ? "#f3f4f6" : "#ffffff",
            border: `1.5px ${it.grey ? "dashed" : "solid"} ${isSel ? "#d97706" : isHi ? "#dc2626" : it.color}`,
            fontStyle: it.grey ? "italic" : "normal",
          },
        });
      });
      y += h + 24;
    }

    const rfEdges: Edge[] = graph.edges.map((e, i) => {
      const active = selectedId !== null && (e.callee_id === selectedId || e.caller_id === selectedId || (highlight.has(e.caller_id) && (highlight.has(e.callee_id) || e.callee_id === selectedId)));
      const grey = e.confidence === "unresolved";
      return {
        id: `e${i}`,
        source: e.caller_id,
        target: e.callee_id,
        animated: active && !grey,
        hidden: selectedId !== null && !active,
        style: {
          stroke: grey ? "#cbd5e1" : active ? "#dc2626" : e.confidence === "likely" ? "#94a3b8" : "#64748b",
          strokeDasharray: grey || e.confidence === "likely" ? "4 3" : undefined,
          strokeWidth: active ? 2 : 1,
          opacity: selectedId !== null || graph.edges.length < 400 ? 1 : 0.35,
        },
      };
    });
    return { nodes: rfNodes, edges: rfEdges };
  }, [graph, selectedId, highlight]);

  return (
    <ReactFlow
      nodes={nodes}
      edges={edges}
      onNodeClick={(_, n) => {
        if (!n.id.startsWith("group:") && !n.id.startsWith("label:")) onSelect(n.id);
      }}
      fitView
      minZoom={0.05}
      onlyRenderVisibleElements
      nodesConnectable={false}
      proOptions={{ hideAttribution: true }}
    >
      <Background />
      <Controls />
      <MiniMap pannable zoomable />
    </ReactFlow>
  );
}
