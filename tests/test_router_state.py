import importlib.util
import unittest
from pathlib import Path

root = Path(__file__).resolve().parents[1]
path = root / "infrastructure/deployment/router_state.py"
spec = importlib.util.spec_from_file_location("router_state", path)
assert spec and spec.loader
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class RouterStateTests(unittest.TestCase):
    def setUp(self):
        self.config = (root / "infrastructure/deployment/router/routes.conf").read_text()

    def test_selected_backend_changes_only(self):
        target = "pine-sf-" + "b" * 40 + ":3000"
        result = module.updated(self.config, {"storefront": target})
        self.assertEqual(module.targets(result), {"storefront": target, "dashboard": "dashboard:3000", "api": "nginx:8080"})
        self.assertEqual(result.replace(target, "storefront:3000"), self.config)

    def test_rejects_invalid_targets_and_missing_backends(self):
        with self.assertRaises(ValueError):
            module.updated(self.config, {"api": "bad; include /etc/passwd"})
        with self.assertRaises(ValueError):
            module.targets(self.config.replace("set $backend nginx:8080;", ""))

    def test_api_nginx_changes_only_fastcgi_host(self):
        source = (root / "infrastructure/nginx/api.conf").read_text()
        candidate = "pine-api-" + "b" * 40
        changed = module.api_nginx(source, candidate)
        self.assertEqual(changed.replace(candidate, "api"), source)


if __name__ == "__main__":
    unittest.main()
