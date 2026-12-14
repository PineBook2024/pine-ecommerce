# Dependency security findings

Checked 15 October 2026 using the installed lockfiles. Composer audit reported no security advisories. pnpm production audit reported **2 high and 2 moderate** findings in the Expo toolchain dependency graph. This is a failed release check, not a successful security sign-off.

| Package           | Severity | Advisory                                                                 | Observed dependency path                                           |
| ----------------- | -------- | ------------------------------------------------------------------------ | ------------------------------------------------------------------ |
| node-forge ≤1.4.0 | High     | [GHSA-86w9-cpqp-85rv](https://github.com/advisories/GHSA-86w9-cpqp-85rv) | mobile → expo → @expo/cli → node-forge                             |
| braces ≤3.0.3     | High     | [GHSA-vfj7-8cjw-p6xm](https://github.com/advisories/GHSA-vfj7-8cjw-p6xm) | mobile → expo → @expo/metro → metro-file-map → micromatch → braces |

At inspection, both advisories listed no patched release. No unreviewed cryptographic patch, incompatible dependency substitution or global audit suppression was introduced. These paths are build/development tools rather than marketplace payment or download authorization code; that observation does not close the audit finding.

Before release: re-run the audit; upgrade Expo-compatible fixes when available; review the complete report including moderate findings; verify the release bundle/toolchain and document any security-owner decision. CI retains the high-severity audit gate. The raw local scan can be reproduced with `pnpm audit --prod --json`.
