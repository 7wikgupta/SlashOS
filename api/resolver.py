"""Call resolution: turns parsed Python sources into caller → callee edges.

resolve_calls(modules: {path: source}) -> [{caller_id, callee_id, confidence, line}]
Node ids follow the data contract: "<file>::<qualname>", module-level code is "<file>::<module>".
"""
import ast
import builtins


def module_name(path: str) -> str:
    """'pkg/utils.py' -> 'pkg.utils'; 'pkg/__init__.py' -> 'pkg'."""
    parts = path[:-3].split("/")
    if parts[-1] == "__init__":
        parts = parts[:-1]
    return ".".join(parts)


class _Index:
    """Repo-wide lookup: dotted module name → file, and each file's top-level definitions."""

    def __init__(self, trees: dict):
        self.trees = trees
        self.by_module = {module_name(p): p for p in trees}
        self.defs = {p: _defs(t) for p, t in trees.items()}
        self._imports = {}
        # file → class name → {method names}
        self.methods = {p: _methods(t) for p, t in trees.items()}
        # method name → every "file::Class.method" defining it (for receiver-unknown calls)
        self.method_owners = {}
        for p, classes in self.methods.items():
            for c, names in classes.items():
                for n in names:
                    self.method_owners.setdefault(n, []).append(f"{p}::{c}.{n}")

    def imports(self, path: str) -> dict:
        """Local name → ('symbol', file, qual) | ('module', file) | ('external', dotted) | ('unknown', dotted)."""
        if path not in self._imports:
            self._imports[path] = {}  # cycle guard: a module mid-computation looks import-free
            self._imports[path] = self._compute_imports(path)
        return self._imports[path]

    def _compute_imports(self, path: str) -> dict:
        out = {}
        for node in ast.walk(self.trees[path]):
            if isinstance(node, ast.Import):
                for a in node.names:
                    name = a.name if a.asname else a.name.split(".")[0]
                    target = self.find_module(name)
                    local = a.asname or name
                    out.setdefault(local, ("module", target) if target else ("external", name))
            elif isinstance(node, ast.ImportFrom):
                mod = _absolute(path, node.level, node.module)
                target = self.find_module(mod)
                for a in node.names:
                    if a.name == "*":
                        continue
                    out[a.asname or a.name] = self._lookup(mod, target, a.name)
        return out

    def _lookup(self, mod: str, target, name: str):
        full = f"{mod}.{name}" if mod else name
        if target and name in self.defs[target]:
            return ("symbol", target, self.defs[target][name])
        sub = self.find_module(full)
        if sub:
            return ("module", sub)
        if target is None:
            return ("external", full)
        reexport = self.imports(target).get(name)  # e.g. pkg/__init__.py: from .loader import load_config
        if reexport and reexport[0] in ("symbol", "module"):
            return reexport
        return ("unknown", full)

    def find_module(self, dotted: str):
        if dotted in self.by_module:
            return self.by_module[dotted]
        # src/ layouts and nested roots: accept a unique suffix match.
        hits = [p for m, p in self.by_module.items() if m.endswith("." + dotted)]
        return hits[0] if len(hits) == 1 else None


def _defs(tree):
    """Top-level function/class names → qualname."""
    out = {}
    for node in tree.body:
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
            out[node.name] = node.name
    return out


def _methods(tree):
    out = {}
    for node in tree.body:
        if isinstance(node, ast.ClassDef):
            out[node.name] = {
                b.name for b in node.body if isinstance(b, (ast.FunctionDef, ast.AsyncFunctionDef))
            }
    return out


def _absolute(path: str, level: int, module) -> str:
    """Resolve a (possibly relative) import's module to a dotted name."""
    if level == 0:
        return module or ""
    pkg = module_name(path).split(".")
    if not path.endswith("__init__.py"):
        pkg = pkg[:-1]
    base = pkg[: len(pkg) - (level - 1)] if level > 1 else pkg
    return ".".join([*base, module] if module else base)


_BUILTINS = set(dir(builtins))


def _dotted(node):
    """a.b.c attribute chain rooted at a Name → ['a','b','c'], else None."""
    parts = []
    while isinstance(node, ast.Attribute):
        parts.append(node.attr)
        node = node.value
    if isinstance(node, ast.Name):
        return [node.id, *reversed(parts)]
    return None


class _CallVisitor(ast.NodeVisitor):
    def __init__(self, path, index, imports):
        self.path = path
        self.index = index
        self.defs = index.defs[path]
        self.imports = imports
        self.scope = []
        self.classes = []  # enclosing top-level class name, if any, per scope level
        self.edges = []

    def _caller(self):
        return f"{self.path}::{'.'.join(self.scope)}" if self.scope else f"{self.path}::<module>"

    def visit_FunctionDef(self, node):
        self.scope.append(node.name)
        self.generic_visit(node)
        self.scope.pop()

    visit_AsyncFunctionDef = visit_FunctionDef

    def visit_ClassDef(self, node):
        self.classes.append(node.name if not self.scope else None)
        self.scope.append(node.name)
        self.generic_visit(node)
        self.scope.pop()
        self.classes.pop()

    def _emit(self, node, callee, confidence):
        self.edges.append({"caller_id": self._caller(), "callee_id": callee, "confidence": confidence, "line": node.lineno})

    def _is_external(self, f):
        head = f
        while isinstance(head, ast.Attribute):
            head = head.value
        if not isinstance(head, ast.Name) or head.id in self.defs:
            return False
        imp = self.imports.get(head.id)
        return bool(imp and imp[0] == "external")

    def visit_Call(self, node):
        hit = self._resolve(node.func)
        if not hit and self._is_external(node.func):
            pass  # call into a library outside the repo: not part of this graph
        elif hit:
            self._emit(node, *hit)
        elif not (isinstance(node.func, ast.Name) and node.func.id in _BUILTINS):
            written = ast.unparse(node.func)
            self._emit(node, "?::" + (written if len(written) <= 80 else written[:77] + "..."), "unresolved")
        self.generic_visit(node)

    def _resolve(self, f):
        """Return (callee_id, confidence) or None if we can't tell."""
        if isinstance(f, ast.Name):
            if f.id in self.defs:
                return f"{self.path}::{self.defs[f.id]}", "exact"
            imp = self.imports.get(f.id)
            if imp and imp[0] == "symbol":
                return f"{imp[1]}::{imp[2]}", "exact"
            return None
        dotted = _dotted(f) if isinstance(f, ast.Attribute) else None
        if not dotted:
            return None
        cls = self.classes[-1] if self.classes else None
        if len(dotted) == 2 and dotted[0] in ("self", "cls") and cls:
            if dotted[1] in self.index.methods[self.path].get(cls, ()):
                return f"{self.path}::{cls}.{dotted[1]}", "exact"
            return None
        hit = self._resolve_dotted(dotted)
        if hit:
            return hit, "exact"
        # Unknown receiver: if exactly one class in the repo has this method, call it likely.
        owners = self.index.method_owners.get(dotted[-1], [])
        if len(owners) == 1 and not dotted[-1].startswith("__"):
            return owners[0], "likely"
        return None

    def _resolve_dotted(self, parts):
        """['u', 'clean'] or ['pkg', 'utils', 'clean'] → node id, via module imports."""
        head = self.imports.get(parts[0])
        if not head or head[0] != "module":
            return None
        mod_name = module_name(head[1])
        for i in range(len(parts) - 1, 0, -1):
            mod = self.index.find_module(".".join([mod_name, *parts[1:i]]) if i > 1 else mod_name)
            if mod and parts[i] in self.index.defs[mod]:
                return f"{mod}::{'.'.join([self.index.defs[mod][parts[i]], *parts[i + 1:]])}"
        return None


def parse_all(modules: dict) -> dict:
    """{path: source} → {path: ast.Module}, silently dropping files that don't parse."""
    trees = {}
    for p, src in modules.items():
        try:
            trees[p] = ast.parse(src)
        except (SyntaxError, ValueError):
            continue
    return trees


def resolve_calls(modules: dict) -> list:
    trees = parse_all(modules)
    index = _Index(trees)
    edges = []
    for path, tree in trees.items():
        v = _CallVisitor(path, index, index.imports(path))
        v.visit(tree)
        edges.extend(v.edges)
    return edges


# Vercel turns every api/*.py into an endpoint and requires a `handler`; this module is a library,
# so expose a stub that 404s instead of failing the build.
from http.server import BaseHTTPRequestHandler  # noqa: E402


class handler(BaseHTTPRequestHandler):
    def do_GET(self):
        self.send_response(404)
        self.end_headers()

    do_POST = do_GET
