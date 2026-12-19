# Decisions

- **Graph library:** reactflow vs cytoscape → **reactflow** (what the spec names; with `onlyRenderVisibleElements` and file-grouped layout it should handle a few hundred nodes; revisit cytoscape if it's slow).
- **Graph layout:** dagre/elk auto-layout vs a simple file-grouped column grid → **column grid of per-file group boxes**. No extra dependency, it's deterministic, and it matches "nodes grouped by file".
- **Local dev for the Python function:** `vercel dev` (needs login) vs a stdlib `http.server` wrapper plus a dev-only Next rewrite → **wrapper** (`scripts/dev_api.py`). Production uses Vercel's native `api/*.py` routing, so the rewrite is off outside development.
- **Zipball download:** `api.github.com/repos/{o}/{r}/zipball` via `urllib` (stdlib, no deps). Local timing: about 1.0 s for both demo repos (416 KB and 574 KB).
