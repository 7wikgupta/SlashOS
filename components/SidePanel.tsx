"use client";

import type { GraphEdge } from "@/lib/types";
import { blastRadius, groupByFile, type GraphIndex } from "@/lib/graph";
import { useMemo } from "react";

interface Props {
  idx: GraphIndex;
  id: string;
  onSelect: (id: string) => void;
  onClose: () => void;
}

const conf = (c: string) => <span className={`tag tag-${c}`}>{c}</span>;
const label = (id: string) => (id.startsWith("?::") ? id.slice(3) : id.split("::")[1]);

function EdgeList({ edges, side, idx, onSelect }: { edges: GraphEdge[]; side: "caller_id" | "callee_id"; idx: GraphIndex; onSelect: (id: string) => void }) {
  if (!edges.length) return <p className="muted">none</p>;
  const sorted = [...edges].sort((a, b) => (a.confidence === "unresolved" ? 1 : 0) - (b.confidence === "unresolved" ? 1 : 0));
  return (
    <ul className="list">
      {sorted.map((e, i) => {
        const target = e[side];
        const n = idx.byId.get(target);
        const grey = e.confidence === "unresolved";
        return (
          <li key={i} className={grey ? "grey" : ""}>
            {n ? (
              <button className="link" onClick={() => onSelect(target)}>
                {label(target)}
              </button>
            ) : (
              <code>{label(target)}</code>
            )}{" "}
            {conf(e.confidence)} <span className="muted">{n ? n.file : ""}:{side === "caller_id" ? e.line : e.line}</span>
          </li>
        );
      })}
    </ul>
  );
}

export default function SidePanel({ idx, id, onSelect, onClose }: Props) {
  const node = idx.byId.get(id);
  const br = useMemo(() => blastRadius(idx, id), [idx, id]);
  if (!node) {
    return (
      <aside className="panel">
        <button className="close" onClick={onClose}>×</button>
        <h3 className="grey">{label(id)}</h3>
        <p className="muted">Unresolved call target: SlashOS couldn&apos;t tell statically which function this is (dynamic call, method on an unknown object, or attribute).</p>
        <h4>Called from</h4>
        <EdgeList edges={idx.callers.get(id) ?? []} side="caller_id" idx={idx} onSelect={onSelect} />
      </aside>
    );
  }
  const callers = idx.callers.get(id) ?? [];
  const callees = idx.callees.get(id) ?? [];
  const groups = groupByFile(br.affected.sort((a, b) => a.depth - b.depth));
  const maxDepth = br.affected.reduce((m, a) => Math.max(m, a.depth), 0);
  return (
    <aside className="panel">
      <button className="close" onClick={onClose}>×</button>
      <h3>{label(id)}</h3>
      <p className="muted">
        {node.kind} · {node.file}:{node.line}
      </p>

      <section className="blast">
        <h4>Blast radius</h4>
        <p className="big">
          {br.affected.length} <span>function{br.affected.length === 1 ? "" : "s"} affected across {groups.length} file{groups.length === 1 ? "" : "s"}{maxDepth ? `, up to ${maxDepth} hops away` : ""}</span>
        </p>
        {br.skippedUnresolved.length > 0 && (
          <p className="warn">
            + {br.skippedUnresolved.length} unresolved call{br.skippedUnresolved.length === 1 ? "" : "s"} with a matching name were skipped; they might also reach this code.
          </p>
        )}
        {groups.map(([file, items]) => (
          <details key={file} open={groups.length <= 6}>
            <summary>
              {file} <span className="muted">({items.length})</span>
            </summary>
            <ul className="list">
              {items.map((a) => (
                <li key={a.node.id}>
                  <span className="depth">d{a.depth}</span>{" "}
                  <button className="link" onClick={() => onSelect(a.node.id)}>
                    {label(a.node.id)}
                  </button>
                  {a.viaLikely && <span className="tag tag-likely">via likely</span>}
                </li>
              ))}
            </ul>
          </details>
        ))}
        {br.skippedUnresolved.length > 0 && (
          <details>
            <summary className="grey">Skipped unresolved calls ({br.skippedUnresolved.length})</summary>
            <EdgeList edges={br.skippedUnresolved} side="caller_id" idx={idx} onSelect={onSelect} />
          </details>
        )}
      </section>

      <h4>Direct callers ({callers.length})</h4>
      <EdgeList edges={callers} side="caller_id" idx={idx} onSelect={onSelect} />
      <h4>Direct callees ({callees.length})</h4>
      <EdgeList edges={callees} side="callee_id" idx={idx} onSelect={onSelect} />
    </aside>
  );
}
