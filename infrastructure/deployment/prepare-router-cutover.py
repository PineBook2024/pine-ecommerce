#!/usr/bin/env python3
"""Prepare an ecommerce-only host Nginx vhost pointing at the loopback router."""

import sys
from pathlib import Path

PORTS = {3300: 4300, 3301: 4301, 3302: 4302}
DOMAINS = (
    "store.pinedigitalhub.com",
    "storeadmin.pinedigitalhub.com",
    "storeapi.pinedigitalhub.com",
)


def cutover_config(source: str) -> str:
    for domain in DOMAINS:
        if source.count(f"server_name {domain};") != 2:
            # Each domain has one TLS block and one Certbot HTTP redirect block.
            raise ValueError(f"Unexpected vhost layout for {domain}")
    updated = source
    for old_port, new_port in PORTS.items():
        old = f"proxy_pass http://127.0.0.1:{old_port};"
        if updated.count(old) != 1:
            raise ValueError(f"Expected exactly one proxy route to {old_port}")
        updated = updated.replace(old, f"proxy_pass http://127.0.0.1:{new_port};")
    return updated


if __name__ == "__main__":
    if len(sys.argv) != 3:
        raise SystemExit("usage: prepare-router-cutover.py CURRENT_VHOST OUTPUT_VHOST")
    current = Path(sys.argv[1])
    output = Path(sys.argv[2])
    if current.resolve() == output.resolve():
        raise SystemExit("Output must be a separate file")
    output.write_text(cutover_config(current.read_text(encoding="utf-8")), encoding="utf-8")
