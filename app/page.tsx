"use client";

import { useEffect, useState } from "react";
import GraphView from "@/components/GraphView";
import type { Graph } from "@/lib/types";

export default function Home() {
  const [graph, setGraph] = useState<Graph | null>(null);
  const [selected, setSelected] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/analyze", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })
      .then((r) => r.json())
      .then(setGraph);
  }, []);

  return (
    <main style={{ height: "100vh", display: "flex", flexDirection: "column" }}>
      <header style={{ padding: 12, borderBottom: "1px solid #e2e8f0" }}>
        <b>SlashOS</b> — {graph ? `${graph.repo}: ${graph.stats.functions} functions, ${graph.stats.edges} edges` : "loading…"}
      </header>
      <div style={{ flex: 1 }}>{graph && <GraphView graph={graph} selectedId={selected} highlight={new Set()} onSelect={setSelected} />}</div>
    </main>
  );
}
