"""Read-only, dependency-free regression for the first-request monthly quota race."""
import ast
import pathlib
import unittest

class QuotaReadTest(unittest.TestCase):
    def test_missing_month_does_not_overwrite_concurrent_reservation(self):
        source = pathlib.Path(__file__).with_name("app.py").read_text()
        func = next(n for n in ast.parse(source).body
                    if isinstance(n, ast.FunctionDef) and n.name == "quota")
        func.decorator_list = []
        state = {"data": None}
        class Ref:
            def get(self):
                # Reader observes absence; reserve_quota commits before the reader returns.
                state["data"] = {"used": 120}
                return type("Snap", (), {"exists": False})()
            def set(self, data):
                state["data"] = data
        ns = dict(require_auth=lambda: ({"jti": "test"}, None),
                  rate_limited=lambda *a: False,
                  current_period=lambda: "2027-01", get_db=lambda: None,
                  quota_doc_ref=lambda *a: Ref(),
                  initial_quota=lambda p: {"used": 0},
                  quota_view=lambda p, data: data, jsonify=lambda d: d,
                  err=lambda *a: self.fail(str(a)))
        exec(compile(ast.Module(body=[func], type_ignores=[]), "app.py", "exec"), ns)
        self.assertEqual(ns["quota"](), {"used": 0})
        self.assertEqual(state["data"], {"used": 120})

if __name__ == "__main__":
    unittest.main()
