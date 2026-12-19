# SlashOS — spec for Claude Code

## What we're building
A web app: paste a public GitHub URL of a **Python** repo → see a map of its files and functions → click any function to see who calls it and **what breaks if you change it** (blast radius) → generate an `AGENTS.md` for the repo from the graph.

Everyday problem: developers spend a large share of their day working out what code does and what a change will break. Code is written file by file, but understanding it means following connections across files.

## Hard deadline
Deployed and demo-ready by **5 PM IST**. Ship the core flow first; polish later. Never leave the app in a broken state on `main`.

## Stack (do not change without asking)
- Next.js (App Router, TypeScript) frontend, deployed on Vercel
- Python serverless function at `api/analyze.py` (Vercel Python runtime) using the standard-library `ast` module. No tree-sitter.
- Graph rendering: `reactflow` (or `cytoscape` if reactflow is slow for >300 nodes)
- No database. No auth.

## Limits
- Python files only. Cap at 300 `.py` files / 5 MB; return a clear error above that.
- Download repos via GitHub's zipball/tarball URL, not `git clone`.

## Data contract (fixed — every part of the app codes against this)
`POST /api/analyze` body: `{ "repo_url": "https://github.com/owner/repo" }`

Response:
```json
{
  "repo": "owner/repo",
  "nodes": [
    {
      "id": "pkg/utils.py::parse_date",
      "name": "parse_date",
      "kind": "function | method | class | module",
      "file": "pkg/utils.py",
      "line": 42,
      "parent": "pkg/utils.py::DateHelper"
    }
  ],
  "edges": [
    {
      "caller_id": "pkg/api.py::handle",
      "callee_id": "pkg/utils.py::parse_date",
      "confidence": "exact | likely | unresolved",
      "line": 17
    }
  ],
  "stats": { "files": 0, "functions": 0, "edges": 0, "unresolved": 0, "ms": 0 }
}
```
- Node id = `<file path>::<qualified name>` (methods: `file::Class.method`; module node: `file::<module>`). `parent` is null for top-level nodes.
- Unresolved calls: `callee_id` = `?::<called name as written>`.
- Errors: `{ "error": "too_large | not_found | not_python | timeout", "message": "..." }` with a 4xx status.

**Blast radius** of a node = every node that reaches it by following edges backwards (transitive callers), BFS, computed in the frontend. Only `exact` and `likely` edges count; report how many `unresolved` edges were skipped. Return each affected node with its depth (1 = direct caller).

## Phases — do them in order, commit after each, don't stop between phases

### Phase 1 — Deploy skeleton (target: 20 min)
- Next.js app + `api/analyze.py` returning a hardcoded graph JSON.
- Deploy to Vercel. **Acceptance:** the live URL calls `/api/analyze` and renders the hardcoded graph.
- Also test: can the deployed function download a GitHub zipball within the time limit? Report the timing.

### Phase 2 — Parsing (target: 40 min)
- `api/analyze.py`: download repo → parse every `.py` with `ast` → extract modules, classes, functions/methods (name, file, line), imports.
- **Call resolution lives in `api/resolver.py`.** [OWNER: CLAUDE]
  - If HUMAN: create only the interface + tests below, then move on. Do not implement it.
  - Interface: `resolve_calls(modules: dict) -> list[Edge]`, where Edge = `{caller_id, callee_id, confidence: "exact" | "likely" | "unresolved"}`
  - Tests in `tests/test_resolver.py` using a small fixture repo in `tests/fixtures/` covering: same-file calls, `from x import y`, `import x as z`, method calls on `self`, unresolvable dynamic calls.
- Output JSON: `{nodes: [...], edges: [...], stats: {...}}`

### Phase 3 — UI (target: 40 min)
- Home page: URL input + "Map it" button + loading state + error state.
- Graph view: nodes grouped by file; click a function → side panel showing:
  - direct callers, direct callees
  - **blast radius**: all transitive callers (BFS up the call graph), count + list, grouped by file
- Show unresolved calls honestly (greyed out), don't hide them.

### Phase 4 — AGENTS.md generator (only after Phases 1–3 are live)
- Button "Generate AGENTS.md" → markdown built from the graph: module overview, entry points (functions with no callers), most-depended-on functions (highest blast radius), hot files.
- Template-based first. LLM summary only if time remains.

## Working rules
- Keep going through the phases without asking for approval unless something blocks you.
- After each phase: run tests, commit with a clear message, push (Vercel auto-deploys), then confirm the live URL works.
- If a choice has real tradeoffs (library, approach), pick the simpler one, and add a line to `DECISIONS.md`: options considered, what you chose, why.
- Demo repos to test with: https://github.com/7wikgupta/Oz, https://github.com/7wikgupta/demandsupplyharabara
- Use the TDD skill for api/resolver.py only.

