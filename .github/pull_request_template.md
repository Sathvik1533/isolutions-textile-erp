## Task
- Task ID: <!-- e.g. T04 -->
- Milestone: <!-- e.g. M2 -->
- NFR IDs: <!-- e.g. N08, N13 -->

## What changed and why
<!-- 2–5 lines. Link the requirement/decision this implements. -->

## How to test locally
```bash
# exact commands
```

## Evidence (actual results only)
| Check | Result (PASS / FAIL / NOT RUN + reason) | Link or output |
|---|---|---|
| Lint / format | | |
| Type check | | |
| Unit tests | | |
| Integration tests | | |
| Secret / dependency scan | | |
| Device / browser check (if UI) | | |

## Risk review
- [ ] Tenant isolation and permissions checked server-side (or N/A)
- [ ] No secrets, real customer data or personal data in code, logs, fixtures or AI prompts
- [ ] Migration is backward compatible and has a rollback/forward-fix plan (or N/A)
- [ ] Loading, empty, error, offline and permission-revoked states handled (or N/A)
- [ ] Cost impact (AI, messaging, cloud) stated (or N/A)
- [ ] Business schema used here is marked TEMP if not yet approved

## Handoff
- [ ] docs/PROGRESS.md updated
- [ ] HANDOFF.md checkpoint updated
- [ ] docs/LEARNING.md / DATA-FLOWS.md updated if a concept or flow was introduced

## CodeRabbit evidence
Reviewed commit and review URL, or NOT RUN with reason. List verified findings, fixes, false positives and tracked debt. Follow docs/CODE-REVIEW.md.
