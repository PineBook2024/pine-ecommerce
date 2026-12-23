import importlib.util
import unittest
from pathlib import Path

path = Path(__file__).resolve().parents[1] / "infrastructure/deployment/prepare-router-cutover.py"
spec = importlib.util.spec_from_file_location("router_cutover", path)
assert spec and spec.loader
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class RouterCutoverTests(unittest.TestCase):
    def setUp(self):
        self.current = "\n".join(
            f"server_name {domain};\nproxy_pass http://127.0.0.1:{port};\nserver_name {domain};"
            for domain, port in zip(module.DOMAINS, module.PORTS)
        )

    def test_changes_only_three_ecommerce_ports(self):
        updated = module.cutover_config(self.current)
        for old_port, new_port in module.PORTS.items():
            self.assertNotIn(f"proxy_pass http://127.0.0.1:{old_port};", updated)
            self.assertIn(f"proxy_pass http://127.0.0.1:{new_port};", updated)
        self.assertEqual(updated.replace("4300", "3300").replace("4301", "3301").replace("4302", "3302"), self.current)

    def test_rejects_unexpected_vhost(self):
        with self.assertRaises(ValueError):
            module.cutover_config(self.current.replace("server_name storeapi.pinedigitalhub.com;", "server_name other.example;", 1))


if __name__ == "__main__":
    unittest.main()
