"use client";

import { useMemo, useState } from "react";
import GraphView from "@/components/GraphView";
import SidePanel from "@/components/SidePanel";
import { blastRadius, buildIndex } from "@/lib/graph";
import { generateAgentsMd } from "@/lib/agentsmd";
import type { ApiError, Graph } from "@/lib/types";

const DEMOS = ["https://github.com/7wikgupta/Oz", "https://github.com/7wikgupta/demandsupplyharabara"];

export default function Home() {
  const [url, setUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [graph, setGraph] = useState<Graph | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [showUnresolved, setShowUnresolved] = useState(false);
  const [query, setQuery] = useState("");
  const [agentsMd, setAgentsMd] = useState<string | null>(null);

  const idx = useMemo(() => (graph ? buildIndex(graph) : null), [graph]);
  const highlight = useMemo(() => {
    if (!idx || !selected) return new Set<string>();
    return new Set(blastRadius(idx, selected).affected.map((a) => a.node.id));
  }, [idx, selected]);
  const shownGraph = useMemo(() => {
    if (!graph || showUnresolved) return graph;
    return { ...graph, edges: graph.edges.filter((e) => e.confidence !== "unresolved") };
  }, [graph, showUnresolved]);

  async function mapIt(target = url) {
    if (!target.trim()) return;
    setUrl(target);
    setLoading(true);
    setError(null);
    setGraph(null);
    setSelected(null);
    setAgentsMd(null);
    try {
      const r = await fetch("/api/analyze", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ repo_url: target.trim() }) });
      const text = await r.text();
      let body: Graph | ApiError;
      try {
        body = JSON.parse(text);
      } catch {
        throw { error: r.status === 504 ? "timeout" : "server_error", message: `Server returned ${r.status}: ${text.slice(0, 200)}` };
      }
      if (!r.ok || "error" in body) throw body;
      setGraph(body as Graph);
      setShowUnresolved((body as Graph).stats.unresolved <= 150);
    } catch (e) {
      setError((e as ApiError).error ? (e as ApiError) : { error: "network", message: String(e) });
    } finally {
      setLoading(false);
    }
  }

  const matches = useMemo(() => {
    if (!graph || query.length < 2) return [];
    const q = query.toLowerCase();
    return graph.nodes.filter((n) => n.kind !== "module" && n.name.toLowerCase().includes(q)).slice(0, 12);
  }, [graph, query]);

  return (
    <main className="app">
      <header className="bar">
        <b className="logo">/SlashOS</b>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            mapIt();
          }}
        >
          <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://github.com/owner/python-repo" aria-label="GitHub repo URL" />
          <button type="submit" disabled={loading}>
            {loading ? "Mapping…" : "Map it"}
          </button>
        </form>
        {graph && (
          <div className="stats">
            <b>{graph.repo}</b> · {graph.stats.files} files · {graph.stats.functions} functions · {graph.stats.edges - graph.stats.unresolved} resolved edges ·{" "}
            <label className="grey">
              <input type="checkbox" checked={showUnresolved} onChange={(e) => setShowUnresolved(e.target.checked)} /> {graph.stats.unresolved} unresolved
            </label>{" "}
            · {(graph.stats.ms / 1000).toFixed(1)}s
          </div>
        )}
        {graph && (
          <button className="secondary" onClick={() => setAgentsMd(generateAgentsMd(graph))}>
            Generate AGENTS.md
          </button>
        )}
      </header>

      {!graph && (
        <section className="hero">
          {loading ? (
            <div className="loading">
              <div className="spinner" />
              <p>Downloading and parsing the repo…</p>
            </div>
          ) : (
            <>
              <h1>What breaks if I change this?</h1>
              <p>Paste a public GitHub URL of a Python repo. SlashOS maps every file and function, then shows who calls what, and the blast radius of any change.</p>
              {error && (
                <div className="error" role="alert">
                  <b>{error.error.replace("_", " ")}</b>: {error.message}
                </div>
              )}
              <p className="muted">
                Try:{" "}
                {DEMOS.map((d) => (
                  <button key={d} className="link" onClick={() => mapIt(d)}>
                    {d.replace("https://github.com/", "")}
                  </button>
                ))}
              </p>
            </>
          )}
        </section>
      )}

      {graph && idx && shownGraph && (
        <div className="workspace">
          <div className="canvas">
            <div className="search">
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find a function…" />
              {matches.length > 0 && (
                <ul>
                  {matches.map((n) => (
                    <li key={n.id}>
                      <button
                        className="link"
                        onClick={() => {
                          setSelected(n.id);
                          setQuery("");
                        }}
                      >
                        {n.id.split("::")[1]} <span className="muted">{n.file}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            {!selected && <div className="hint">Click any function to see its callers and blast radius</div>}
            <GraphView graph={shownGraph} selectedId={selected} highlight={highlight} onSelect={setSelected} />
          </div>
          {selected && <SidePanel idx={idx} id={selected} onSelect={setSelected} onClose={() => setSelected(null)} />}
        </div>
      )}
      {agentsMd && (
        <div className="modal" onClick={() => setAgentsMd(null)}>
          <div className="modal-body" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <b>AGENTS.md</b>
              <span>
                <button className="secondary" onClick={() => navigator.clipboard.writeText(agentsMd)}>Copy</button>{" "}
                <a className="secondary" download="AGENTS.md" href={`data:text/markdown;charset=utf-8,${encodeURIComponent(agentsMd)}`}>Download</a>{" "}
                <button className="close-inline" onClick={() => setAgentsMd(null)}>×</button>
              </span>
            </div>
            <pre>{agentsMd}</pre>
          </div>
        </div>
      )}
    </main>
  );
}
