#!/usr/bin/env python3
"""Select the public staging services affected by a main-branch push."""

import json
import os
import subprocess
import sys
from pathlib import Path

ALL = {"api", "storefront", "dashboard"}
WEB = {"storefront", "dashboard"}
MANUAL_REVIEW_FILES = {
    "infrastructure/deployment/staging.compose.yaml",
    "infrastructure/deployment/deploy-selective.sh",
    "infrastructure/deployment/router_state.py",
    "infrastructure/nginx/api.conf",
}


def requires_manual_review(paths: list[str]) -> bool:
    return any(
        path.startswith("backend/api/database/migrations/") or path in MANUAL_REVIEW_FILES
        for path in paths
    )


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
            "infrastructure/deployment/router.compose.yaml",
            "infrastructure/deployment/router/routes.conf",
            "infrastructure/deployment/prepare-router-cutover.py",
            "infrastructure/deployment/router-cutover-root.sh",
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
        paths = changed_paths(sys.argv[1], sys.argv[2])
        services = affected_services(paths)
        manual_review = requires_manual_review(paths)
    except subprocess.CalledProcessError:
        # Missing history or an unusual push: deploy every image, never guess.
        services = sorted(ALL)
        manual_review = True
    outputs = {
        "services": json.dumps(services),
        "has_changes": str(bool(services)).lower(),
        "manual_review": str(manual_review).lower(),
        **{service: str(service in services).lower() for service in ALL},
    }
    print(f"Affected services: {', '.join(services) or 'none'}")
    with Path(os.environ["GITHUB_OUTPUT"]).open("a", encoding="utf-8") as output:
        for key, value in outputs.items():
            output.write(f"{key}={value}\n")
