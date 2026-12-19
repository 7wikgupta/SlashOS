import os
import sys
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "api"))
from resolver import resolve_calls  # noqa: E402

FIXTURE = os.path.join(ROOT, "tests", "fixtures", "sample")


def load_fixture():
    modules = {}
    for dirpath, _, files in os.walk(FIXTURE):
        for f in files:
            if f.endswith(".py"):
                full = os.path.join(dirpath, f)
                with open(full) as fh:
                    modules[os.path.relpath(full, FIXTURE).replace(os.sep, "/")] = fh.read()
    return modules


class ResolveCallsTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.edges = resolve_calls(load_fixture())

    def confidence(self, caller, callee):
        found = [e["confidence"] for e in self.edges if e["caller_id"] == caller and e["callee_id"] == callee]
        return found[0] if found else None

    def test_same_file_call_is_exact(self):
        self.assertEqual(self.confidence("pkg/utils.py::parse_date", "pkg/utils.py::clean"), "exact")

    def test_from_import_resolves_to_defining_file(self):
        self.assertEqual(self.confidence("pkg/api.py::handle", "pkg/utils.py::parse_date"), "exact")

    def test_relative_from_import_with_alias(self):
        self.assertEqual(self.confidence("pkg/api.py::handle", "pkg/utils.py::clean"), "exact")

    def test_import_as_alias_attribute_call(self):
        edges = [e for e in self.edges if e["caller_id"] == "pkg/api.py::handle" and e["callee_id"] == "pkg/utils.py::clean"]
        self.assertEqual(sorted(e["line"] for e in edges), [8, 9])  # u.clean(...) and scrub(...)

    def test_module_level_call_via_from_package_import_module(self):
        self.assertEqual(self.confidence("main.py::<module>", "pkg/api.py::handle"), "exact")

    def test_self_method_call_is_exact(self):
        self.assertEqual(self.confidence("pkg/utils.py::DateHelper.fmt", "pkg/utils.py::DateHelper.norm"), "exact")

    def test_method_calling_module_function(self):
        self.assertEqual(self.confidence("pkg/utils.py::DateHelper.norm", "pkg/utils.py::parse_date"), "exact")

    def test_dynamic_call_is_unresolved_with_name_as_written(self):
        unresolved = [e for e in self.edges if e["caller_id"] == "pkg/api.py::handle" and e["confidence"] == "unresolved"]
        self.assertEqual(len(unresolved), 1)
        self.assertTrue(unresolved[0]["callee_id"].startswith("?::getattr(req"))
        self.assertEqual(unresolved[0]["line"], 10)

    def test_unknown_receiver_with_unique_method_name_is_likely(self):
        self.assertEqual(self.confidence("pkg/api.py::render", "pkg/utils.py::DateHelper.fmt"), "likely")

    def test_every_edge_has_contract_fields(self):
        for e in self.edges:
            self.assertEqual(set(e), {"caller_id", "callee_id", "confidence", "line"})
            self.assertIn(e["confidence"], {"exact", "likely", "unresolved"})


    def test_package_reexport_is_followed_to_definition(self):
        self.assertEqual(self.confidence("main.py::<module>", "pkg/utils.py::parse_date"), "exact")

    def test_calls_into_external_libraries_are_not_edges(self):
        self.assertFalse([e for e in self.edges if "json" in e["callee_id"]])


class RobustnessTest(unittest.TestCase):
    def test_unparseable_file_is_skipped_not_fatal(self):
        edges = resolve_calls({"bad.py": "print 'py2'\n", "ok.py": "def a():\n    b()\n\ndef b():\n    pass\n"})
        self.assertEqual([(e["caller_id"], e["callee_id"]) for e in edges], [("ok.py::a", "ok.py::b")])


if __name__ == "__main__":
    unittest.main()
