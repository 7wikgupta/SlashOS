import { test } from "node:test";
import assert from "node:assert/strict";
import { blastRadius, buildIndex } from "../graph.ts";
import type { Graph } from "../types.ts";

const n = (id: string, kind = "function") => ({ id, name: id.split("::")[1].split(".").pop()!, kind, file: id.split("::")[0], line: 1, parent: null }) as Graph["nodes"][number];
const e = (a: string, b: string, confidence: "exact" | "likely" | "unresolved" = "exact") => ({ caller_id: a, callee_id: b, confidence, line: 1 });

const g: Graph = {
  repo: "t/t",
  nodes: [n("a.py::target"), n("a.py::f1"), n("b.py::f2"), n("b.py::f3"), n("c.py::lonely"), n("a.py::<module>", "module")],
  edges: [
    e("a.py::f1", "a.py::target"),
    e("b.py::f2", "a.py::f1"),
    e("b.py::f3", "a.py::target", "likely"),
    e("b.py::f2", "b.py::f3"),
    e("a.py::target", "a.py::f1"), // cycle back
    e("c.py::lonely", "?::obj.target", "unresolved"),
    e("a.py::<module>", "?::something_else", "unresolved"),
  ],
  stats: { files: 3, functions: 5, edges: 7, unresolved: 2, ms: 0 },
};

test("blast radius: transitive callers with shortest depth, cycles terminate", () => {
  const r = blastRadius(buildIndex(g), "a.py::target");
  const got = Object.fromEntries(r.affected.map((a) => [a.node.id, a.depth]));
  assert.deepEqual(got, { "a.py::f1": 1, "b.py::f3": 1, "b.py::f2": 2 });
});

test("blast radius: likely edges are followed and flagged", () => {
  const r = blastRadius(buildIndex(g), "a.py::target");
  assert.equal(r.affected.find((a) => a.node.id === "b.py::f3")!.viaLikely, true);
  assert.equal(r.affected.find((a) => a.node.id === "a.py::f1")!.viaLikely, false);
});

test("blast radius: unresolved edges are skipped but reported when names match", () => {
  const r = blastRadius(buildIndex(g), "a.py::target");
  assert.ok(!r.affected.some((a) => a.node.id === "c.py::lonely"));
  assert.deepEqual(r.skippedUnresolved.map((x) => x.callee_id), ["?::obj.target"]);
});

test("blast radius of an uncalled function is empty", () => {
  assert.equal(blastRadius(buildIndex(g), "c.py::lonely").affected.length, 0);
});
