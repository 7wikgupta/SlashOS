# SlashOS

Paste a public GitHub URL of a Python repo. SlashOS maps its files and functions, shows who calls what and the **blast radius** of changing any function, and generates an `AGENTS.md` from the graph.

See `SPEC.md` for the data contract and `DECISIONS.md` for tradeoffs.

## Run locally

```bash
npm install
npm run dev:api      # Python API on :8000 (stdlib only)
npm run dev          # Next.js on :3000; /api/analyze is proxied to :8000 in dev
npm test             # TS (node --test) + Python (unittest) suites
```

On python.org builds of macOS Python, run the API with `SSL_CERT_FILE=/etc/ssl/cert.pem` if HTTPS downloads fail certificate checks.

## Deploy

Import the repo in Vercel (framework: Next.js). `api/analyze.py` is deployed as a Python serverless function (60 s max). Probe zipball timing on a deployment with `GET /api/analyze?probe=owner/repo`. That's the Phase 1 code path, removed in Phase 2. Use `GET /api/analyze?repo_url=…` and read `stats.ms` instead.
