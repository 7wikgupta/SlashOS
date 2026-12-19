import os
import sys
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "api"))
from analyze import ApiError, analyze_sources, parse_repo_url  # noqa: E402
from tests.test_resolver import load_fixture  # noqa: E402


class AnalyzeTest(unittest.TestCase):
    def test_parse_repo_url_variants(self):
        for url in ["https://github.com/a/b", "github.com/a/b.git", "https://github.com/a/b/tree/main/x"]:
            self.assertEqual(parse_repo_url(url), "a/b")
        with self.assertRaises(ApiError):
            parse_repo_url("https://gitlab.com/a/b")

    def test_fixture_graph_matches_contract(self):
        g = analyze_sources("x/y", load_fixture())
        ids = {n["id"] for n in g["nodes"]}
        self.assertIn("pkg/utils.py::DateHelper.fmt", ids)
        fmt = next(n for n in g["nodes"] if n["id"] == "pkg/utils.py::DateHelper.fmt")
        self.assertEqual((fmt["kind"], fmt["parent"], fmt["line"]), ("method", "pkg/utils.py::DateHelper", 13))
        for e in g["edges"]:
            self.assertIn(e["caller_id"], ids)
            self.assertTrue(e["callee_id"] in ids or e["callee_id"].startswith("?::"))
        self.assertEqual(g["stats"]["files"], 4)
