"""Local dev server for api/*.py (Next dev proxies /api/analyze here). Run: python3 scripts/dev_api.py"""
import os
import sys
from http.server import ThreadingHTTPServer

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "api"))
from analyze import handler  # noqa: E402

if __name__ == "__main__":
    port = int(os.environ.get("PORT", "8000"))
    print(f"API on http://127.0.0.1:{port}/api/analyze")
    ThreadingHTTPServer(("127.0.0.1", port), handler).serve_forever()
