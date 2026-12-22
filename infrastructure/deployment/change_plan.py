#!/usr/bin/env python3
"""Select the public staging services affected by a main-branch push."""

import json
import os
import subprocess
import sys
from pathlib import Path

ALL = {"api", "storefront", "dashboard"}
WEB = {"storefront", "dashboard"}


def affected_services(paths: list[str]) -> list[str]:
    affected: set[str] = set()
    for path in paths:
        if path.startswith("backend/api/") or path == "infrastructure/nginx/api.conf":
            affected.add("api")
        elif path.startswith("apps/storefront/"):
            affected.add("storefront")
        elif path.startswith("apps/dashboard/"):
            affected.add("dashboard")
        elif path.startswith("packages/") or path in {
            "package.json",
            "pnpm-lock.yaml",
            "pnpm-workspace.yaml",
            ".npmrc",
            ".dockerignore",
            "infrastructure/deployment/web.Dockerfile",
        }:
            affected.update(WEB)
        elif path in {
            "infrastructure/deployment/staging.compose.yaml",
            "infrastructure/deployment/deploy-staging.sh",
            "infrastructure/deployment/deploy-selective.sh",
        }:
            affected.update(ALL)
        elif path.startswith((".github/", "docs/", "tests/", "apps/mobile/")) or path in {
            "README.md",
            "playwright.config.ts",
            "infrastructure/deployment/change_plan.py",
            "infrastructure/deployment/staging.env.example",
            "infrastructure/deployment/runbook.md",
        }:
            continue
        else:
            # A new build input must never be silently omitted from a release.
            affected.update(ALL)
    return sorted(affected)


def changed_paths(before: str, after: str) -> list[str]:
    if before == "0" * 40:
        return ["infrastructure/deployment/staging.compose.yaml"]
    result = subprocess.run(
        ["git", "diff", "--name-only", "-z", before, after, "--"],
        check=True,
        stdout=subprocess.PIPE,
    )
    return [os.fsdecode(path) for path in result.stdout.split(b"\0") if path]


if __name__ == "__main__":
    if len(sys.argv) != 3:
        raise SystemExit("usage: change_plan.py BEFORE_SHA AFTER_SHA")
    try:
        services = affected_services(changed_paths(sys.argv[1], sys.argv[2]))
    except subprocess.CalledProcessError:
        # Missing history or an unusual push: deploy every image, never guess.
        services = sorted(ALL)
    outputs = {
        "services": json.dumps(services),
        "has_changes": str(bool(services)).lower(),
        **{service: str(service in services).lower() for service in ALL},
    }
    print(f"Affected services: {', '.join(services) or 'none'}")
    with Path(os.environ["GITHUB_OUTPUT"]).open("a", encoding="utf-8") as output:
        for key, value in outputs.items():
            output.write(f"{key}={value}\n")
