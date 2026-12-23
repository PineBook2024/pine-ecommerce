#!/usr/bin/env python3
"""Read and change the three Docker router backends without editing other config."""

import re
import sys
from pathlib import Path

SERVICES = ("storefront", "dashboard", "api")
BACKEND = re.compile(r"(?m)^(\s*set \$backend )([a-z0-9_-]+:[0-9]+)(;)$")
TARGET = re.compile(r"^[a-z0-9_-]+:[0-9]+$")


def targets(source: str) -> dict[str, str]:
    matches = BACKEND.findall(source)
    if len(matches) != len(SERVICES):
        raise ValueError("Expected exactly three router backends")
    return {service: match[1] for service, match in zip(SERVICES, matches)}


def updated(source: str, replacements: dict[str, str]) -> str:
    targets(source)
    if not replacements.keys() <= set(SERVICES):
        raise ValueError("Unknown service")
    if any(not TARGET.fullmatch(target) for target in replacements.values()):
        raise ValueError("Invalid backend target")
    index = 0

    def replace(match: re.Match[str]) -> str:
        nonlocal index
        service = SERVICES[index]
        index += 1
        return match[1] + replacements.get(service, match[2]) + match[3]

    result = BACKEND.sub(replace, source)
    targets(result)
    return result


def api_nginx(source: str, php_host: str) -> str:
    if not re.fullmatch(r"pine-api-[a-f0-9]{40}", php_host):
        raise ValueError("Invalid API candidate name")
    old = "fastcgi_pass api:9000;"
    if source.count(old) != 1:
        raise ValueError("Unexpected API Nginx configuration")
    return source.replace(old, f"fastcgi_pass {php_host}:9000;")


if __name__ == "__main__":
    if len(sys.argv) < 4:
        raise SystemExit("usage: router_state.py get FILE SERVICE | set FILE OUTPUT SERVICE=TARGET... | api-nginx FILE OUTPUT PHP_HOST")
    command = sys.argv[1]
    source = Path(sys.argv[2]).read_text(encoding="utf-8")
    if command == "get" and len(sys.argv) == 4:
        print(targets(source)[sys.argv[3]])
    elif command == "set" and len(sys.argv) >= 5:
        changes = dict(item.split("=", 1) for item in sys.argv[4:])
        Path(sys.argv[3]).write_text(updated(source, changes), encoding="utf-8")
    elif command == "api-nginx" and len(sys.argv) == 5:
        Path(sys.argv[3]).write_text(api_nginx(source, sys.argv[4]), encoding="utf-8")
    else:
        raise SystemExit("Invalid router_state.py arguments")
