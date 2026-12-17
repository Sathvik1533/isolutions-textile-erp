# Technical debt register

Deliberate shortcuts only. Each code shortcut carries a marker: `shortcut: <limit>, <upgrade trigger>` (harvest with `/ponytail-debt` or `grep -rn "shortcut:"`).
Review this list at every milestone end; close, schedule or re-justify each row. A shortcut may never weaken security, tenant isolation, data integrity, idempotency, recovery, tests, accessibility, observability or AI guardrails.

| ID | Date | Location | What was simplified | Limit (when it breaks) | Upgrade trigger | Owner | Status |
|---|---|---|---|---|---|---|---|
| D01 | 2026-12-17 | `.github/workflows/deploy.yml` | Deploy jobs are placeholders that fail if enabled | No staging/prod deploy possible | T24 (M7) staging approval | Sathvik | Open |
| D02 | 2026-12-17 | CI | actionlint/Gitleaks only; app checks skip until code exists | No lint/test coverage for app code | First scaffold (T01/T03) must turn the skipped jobs green | Engineer | Open |
