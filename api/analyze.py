"""POST /api/analyze {repo_url} → {repo, nodes, edges, stats} (see SPEC.md data contract)."""
import ast
import io
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
import zipfile
from http.server import BaseHTTPRequestHandler
from urllib.parse import parse_qs, urlparse

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from resolver import parse_all, resolve_calls  # noqa: E402

MAX_FILES = 300
MAX_PY_BYTES = 5 * 1024 * 1024
MAX_ZIP_BYTES = 80 * 1024 * 1024
DOWNLOAD_TIMEOUT = 25
SKIP_DIRS = {".git", "node_modules", "__pycache__", ".venv", "venv", "env", "site-packages", ".tox", "build", "dist"}

URL_RE = re.compile(r"^(?:https?://)?(?:www\.)?github\.com/([\w.-]+)/([\w.-]+?)(?:\.git)?(?:/.*)?$")


class ApiError(Exception):
    STATUS = {"not_found": 404, "too_large": 413, "not_python": 422, "timeout": 408, "bad_request": 400}

    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code
        self.status = self.STATUS.get(code, 400)


def parse_repo_url(url: str) -> str:
    m = URL_RE.match((url or "").strip())
    if not m:
        raise ApiError("not_found", "That doesn't look like a GitHub repo URL (https://github.com/owner/repo).")
    return f"{m.group(1)}/{m.group(2)}"


def download(repo: str) -> bytes:
    # codeload is not subject to the REST API's 60 req/hour unauthenticated limit.
    req = urllib.request.Request(f"https://codeload.github.com/{repo}/zip/HEAD", headers={"User-Agent": "slashos"})
    try:
        with urllib.request.urlopen(req, timeout=DOWNLOAD_TIMEOUT) as r:
            data = r.read(MAX_ZIP_BYTES + 1)
    except urllib.error.HTTPError as e:
        if e.code == 404:
            raise ApiError("not_found", f"Repo {repo} not found or not public.")
        raise ApiError("timeout", f"GitHub returned HTTP {e.code}.")
    except (TimeoutError, urllib.error.URLError) as e:
        raise ApiError("timeout", f"Downloading {repo} timed out or failed: {e}")
    if len(data) > MAX_ZIP_BYTES:
        raise ApiError("too_large", f"Repo archive is over {MAX_ZIP_BYTES // 2**20} MB.")
    return data


def extract_py(data: bytes) -> dict:
    """zip bytes → {relative path: source} for .py files, enforcing caps."""
    zf = zipfile.ZipFile(io.BytesIO(data))
    files = {}
    total = 0
    for info in zf.infolist():
        if info.is_dir() or not info.filename.endswith(".py"):
            continue
        rel = info.filename.split("/", 1)[1] if "/" in info.filename else info.filename
        if any(part in SKIP_DIRS for part in rel.split("/")[:-1]):
            continue
        total += info.file_size
        files[rel] = info
        if len(files) > MAX_FILES:
            raise ApiError("too_large", f"Repo has more than {MAX_FILES} Python files.")
        if total > MAX_PY_BYTES:
            raise ApiError("too_large", f"Python sources exceed {MAX_PY_BYTES // 2**20} MB.")
    if not files:
        raise ApiError("not_python", "No .py files found in this repo.")
    return {rel: zf.read(info).decode("utf-8", errors="replace") for rel, info in files.items()}


def extract_nodes(trees: dict) -> list:
    nodes = []

    def walk(path, body, scope, parent_id, parent_is_class):
        for n in body:
            if isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
                qual = ".".join([*scope, n.name])
                nid = f"{path}::{qual}"
                kind = "class" if isinstance(n, ast.ClassDef) else ("method" if parent_is_class else "function")
                nodes.append({"id": nid, "name": n.name, "kind": kind, "file": path, "line": n.lineno, "parent": parent_id})
                walk(path, n.body, [*scope, n.name], nid, isinstance(n, ast.ClassDef))
            else:
                # defs nested in if/try/with/for blocks still belong to this scope
                for field in ("body", "orelse", "finalbody", "handlers"):
                    sub = getattr(n, field, None)
                    if isinstance(sub, list) and sub and isinstance(sub[0], ast.AST):
                        walk(path, sub, scope, parent_id, parent_is_class)

    for path in sorted(trees):
        nodes.append({"id": f"{path}::<module>", "name": "<module>", "kind": "module", "file": path, "line": 1, "parent": None})
        walk(path, trees[path].body, [], None, False)
    return nodes


def analyze_sources(repo: str, modules: dict) -> dict:
    t0 = time.time()
    trees = parse_all(modules)
    nodes = extract_nodes(trees)
    ids = {n["id"] for n in nodes}
    edges = []
    for e in resolve_calls({p: modules[p] for p in trees}):
        if e["caller_id"] not in ids:
            continue
        if not e["callee_id"].startswith("?::") and e["callee_id"] not in ids:
            # resolved to a path that has no definition (e.g. inherited attribute) — be honest
            e = {**e, "callee_id": "?::" + e["callee_id"].split("::", 1)[1], "confidence": "unresolved"}
        edges.append(e)
    return {
        "repo": repo,
        "nodes": nodes,
        "edges": edges,
        "stats": {
            "files": len(trees),
            "functions": sum(1 for n in nodes if n["kind"] in ("function", "method")),
            "edges": len(edges),
            "unresolved": sum(1 for e in edges if e["confidence"] == "unresolved"),
            "skipped_files": len(modules) - len(trees),
            "ms": int((time.time() - t0) * 1000),
        },
    }


def analyze(repo_url: str) -> dict:
    t0 = time.time()
    repo = parse_repo_url(repo_url)
    result = analyze_sources(repo, extract_py(download(repo)))
    result["stats"]["ms"] = int((time.time() - t0) * 1000)
    return result


class handler(BaseHTTPRequestHandler):
    def _send(self, status: int, body: dict) -> None:
        payload = json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def _run(self, repo_url):
        try:
            self._send(200, analyze(repo_url))
        except ApiError as e:
            self._send(e.status, {"error": e.code, "message": str(e)})
        except zipfile.BadZipFile:
            self._send(422, {"error": "not_found", "message": "GitHub did not return a valid archive."})

    def do_GET(self):
        q = parse_qs(urlparse(self.path).query)
        self._run(q.get("repo_url", [""])[0])

    def do_POST(self):
        try:
            length = int(self.headers.get("Content-Length") or 0)
            body = json.loads(self.rfile.read(length) or b"{}")
        except (ValueError, json.JSONDecodeError):
            return self._send(400, {"error": "bad_request", "message": "Body must be JSON: {\"repo_url\": ...}"})
        self._run(body.get("repo_url", ""))
