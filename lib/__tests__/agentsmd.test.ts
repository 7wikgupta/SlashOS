import { test } from "node:test";
import assert from "node:assert/strict";
import { generateAgentsMd } from "../agentsmd.ts";
import type { Graph } from "../types.ts";

const node = (id: string, kind = "function") => ({ id, name: id.split("::")[1].split(".").pop()!, kind, file: id.split("::")[0], line: 3, parent: null }) as Graph["nodes"][number];
const g: Graph = {
  repo: "o/r",
  nodes: [node("core/db.py::<module>", "module"), node("core/db.py::connect"), node("web/app.py::<module>", "module"), node("web/app.py::index"), node("web/app.py::about"), node("tests/test_db.py::test_connect")],
  edges: [
    { caller_id: "web/app.py::index", callee_id: "core/db.py::connect", confidence: "exact", line: 5 },
    { caller_id: "web/app.py::about", callee_id: "core/db.py::connect", confidence: "likely", line: 9 },
    { caller_id: "tests/test_db.py::test_connect", callee_id: "core/db.py::connect", confidence: "exact", line: 2 },
    { caller_id: "web/app.py::index", callee_id: "?::request.args.get", confidence: "unresolved", line: 6 },
  ],
  stats: { files: 3, functions: 4, edges: 4, unresolved: 1, ms: 1 },
};

test("AGENTS.md lists entry points, most depended-on, hot files", () => {
  const md = generateAgentsMd(g, { now: new Date("2026-01-01") });
  assert.match(md, /^# AGENTS\.md: o\/r/);
  const section = (h: string) => md.split(`## ${h}`)[1].split("\n## ")[0];
  assert.match(section("Entry points"), /`index`/);
  assert.match(section("Entry points"), /`about`/);
  assert.doesNotMatch(section("Entry points"), /`connect`|test_connect/);
  assert.match(section("Most depended-on functions"), /\| `connect` \| core\/db\.py:3 \| 3 \| 3 \| 2 \|/);
  assert.match(section("Hot files"), /\| `core\/db\.py` \| 2 \| 0 \| 1 \|/);
});
