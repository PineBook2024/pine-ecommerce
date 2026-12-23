import importlib.util
import unittest
from pathlib import Path

path = Path(__file__).resolve().parents[1] / "infrastructure/deployment/change_plan.py"
spec = importlib.util.spec_from_file_location("change_plan", path)
assert spec and spec.loader
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class ChangePlanTests(unittest.TestCase):
    def test_project_only_changes(self):
        self.assertEqual(module.affected_services(["apps/storefront/src/app/page.tsx"]), ["storefront"])
        self.assertEqual(module.affected_services(["apps/dashboard/src/app/page.tsx"]), ["dashboard"])
        self.assertEqual(module.affected_services(["backend/api/app/Models/User.php"]), ["api"])

    def test_shared_web_and_deployment_inputs(self):
        self.assertEqual(module.affected_services(["packages/api-client/src/index.ts"]), ["dashboard", "storefront"])
        self.assertEqual(module.affected_services(["pnpm-lock.yaml"]), ["dashboard", "storefront"])
        self.assertEqual(module.affected_services(["infrastructure/deployment/staging.compose.yaml"]), ["api", "dashboard", "storefront"])

    def test_non_deployed_and_unknown_inputs(self):
        self.assertEqual(module.affected_services(["docs/readme.md", "apps/mobile/app.tsx", "infrastructure/deployment/router/routes.conf"]), [])
        self.assertEqual(module.affected_services(["new-build-config.toml"]), ["api", "dashboard", "storefront"])

    def test_schema_and_runtime_config_need_manual_review(self):
        self.assertTrue(module.requires_manual_review(["backend/api/database/migrations/2026_01_01.php"]))
        self.assertTrue(module.requires_manual_review(["infrastructure/deployment/staging.compose.yaml"]))
        self.assertFalse(module.requires_manual_review(["apps/storefront/src/app/page.tsx"]))


if __name__ == "__main__":
    unittest.main()
