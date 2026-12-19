# Decisions

- **Graph library:** reactflow vs cytoscape → **reactflow** (what the spec names; with `onlyRenderVisibleElements` and file-grouped layout it should handle a few hundred nodes; revisit cytoscape if it's slow).
- **Graph layout:** dagre/elk auto-layout vs a simple file-grouped column grid → **column grid of per-file group boxes**. No extra dependency, it's deterministic, and it matches "nodes grouped by file".
- **Local dev for the Python function:** `vercel dev` (needs login) vs a stdlib `http.server` wrapper plus a dev-only Next rewrite → **wrapper** (`scripts/dev_api.py`). Production uses Vercel's native `api/*.py` routing, so the rewrite is off outside development.
- **Zipball download:** `api.github.com/repos/{o}/{r}/zipball` via `urllib` (stdlib, no deps). Local timing: about 1.0 s for both demo repos (416 KB and 574 KB).
- **Resolver input shape:** `resolve_calls({path: source})` vs pre-parsed ASTs → **sources** (trivial for tests to build; `parse_all` is exported so `analyze.py` parses once for nodes and once inside the resolver, which is cheap at ≤300 files).
- **Confidence rules:** `exact` = same-file def, import (incl. aliases, relative imports, package re-exports), `module.attr` through an imported module, `self./cls.` method on the enclosing class. `likely` = `obj.m()` with an unknown receiver where exactly one class in the repo defines `m`. Everything else in the repo is `unresolved` (`?::<call as written>`).
- **Calls into external libraries and builtins** (`pd.DataFrame`, `json.dumps`, `len`) are **dropped**, not marked unresolved. They can never be in-repo callers or callees, so they don't affect blast radius; including them roughly doubled the unresolved count with noise (Oz: 738 → 533).
- **`api/resolver.py` exposes a stub 404 `handler`:** Vercel treats every `api/*.py` as a function. The stub keeps the spec's file location without risking a build failure.
- **Download:** `codeload.github.com/{repo}/zip/HEAD` rather than `api.github.com/.../zipball`. It isn't subject to the 60 req/h unauthenticated REST API limit (Vercel egress IPs are shared).
- **Error status codes:** not_found 404, too_large 413, not_python 422, timeout 408.
- **Large graphs in the UI:** unresolved-call nodes are hidden by default when there are more than 150 (toggle in the header). With nothing selected, edges are drawn faintly; selecting a function shows only its edges plus blast-radius edges, so 900+ function graphs stay readable.
- **"Unresolved edges skipped" in blast radius:** BFS never follows unresolved edges. We report the unresolved calls whose written name ends in the name of a function in the radius (e.g. `?::helper.fmt` for `fmt`), since those are the possible callers we couldn't confirm.
- **Frontend tests:** `node --test` on TS directly (Node ≥23 strips types) vs adding vitest/jest → **node --test**, no new dependency.
- **AGENTS.md generation:** server-side vs client-side → **client-side** (`lib/agentsmd.ts`). The graph is already in the browser, it takes about 20 ms on a 900-function repo, and it needs no second request. Template only; no LLM summary yet.
- **"Hot files" ranking:** distinct other files calling into the file (×3), plus a small boost from the total non-test blast radius of its functions. Test files are excluded from entry points, most-depended-on and hot files, but still count as callers.
