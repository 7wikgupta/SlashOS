"""POST /api/analyze — Phase 1: returns a hardcoded graph. GET ?probe=owner/repo times a zipball download."""
import io
import json
import time
import urllib.request
import zipfile
from http.server import BaseHTTPRequestHandler
from urllib.parse import parse_qs, urlparse

SAMPLE = {
    "repo": "sample/hardcoded",
    "nodes": [
        {"id": "app.py::<module>", "name": "<module>", "kind": "module", "file": "app.py", "line": 1, "parent": None},
        {"id": "app.py::main", "name": "main", "kind": "function", "file": "app.py", "line": 3, "parent": None},
        {"id": "utils.py::<module>", "name": "<module>", "kind": "module", "file": "utils.py", "line": 1, "parent": None},
        {"id": "utils.py::parse", "name": "parse", "kind": "function", "file": "utils.py", "line": 1, "parent": None},
        {"id": "utils.py::clean", "name": "clean", "kind": "function", "file": "utils.py", "line": 5, "parent": None},
    ],
    "edges": [
        {"caller_id": "app.py::main", "callee_id": "utils.py::parse", "confidence": "exact", "line": 4},
        {"caller_id": "utils.py::parse", "callee_id": "utils.py::clean", "confidence": "exact", "line": 2},
        {"caller_id": "app.py::main", "callee_id": "?::getattr(obj, name)", "confidence": "unresolved", "line": 5},
    ],
    "stats": {"files": 2, "functions": 3, "edges": 3, "unresolved": 1, "ms": 0},
}


def probe(repo: str) -> dict:
    t0 = time.time()
    req = urllib.request.Request(f"https://api.github.com/repos/{repo}/zipball", headers={"User-Agent": "slashos"})
    with urllib.request.urlopen(req, timeout=20) as r:
        data = r.read()
    t1 = time.time()
    names = zipfile.ZipFile(io.BytesIO(data)).namelist()
    return {"repo": repo, "bytes": len(data), "files": len(names), "download_ms": int((t1 - t0) * 1000)}


class handler(BaseHTTPRequestHandler):
    def _send(self, status: int, body: dict) -> None:
        payload = json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def do_GET(self):
        q = parse_qs(urlparse(self.path).query)
        if "probe" in q:
            try:
                self._send(200, probe(q["probe"][0]))
            except Exception as e:  # noqa: BLE001
                self._send(502, {"error": "timeout", "message": str(e)})
            return
        self._send(200, SAMPLE)

    def do_POST(self):
        self._send(200, SAMPLE)
