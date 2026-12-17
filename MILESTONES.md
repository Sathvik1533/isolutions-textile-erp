# Milestones and owners
| Milestone | Deliverable | Exit evidence | Owner |
|---|---|---|---|
| M0 | **Open — T00.2 verified, T27 pending owner approval of device, traffic, retention and risk evidence. Local T01 may proceed.** Baseline docs, version and contract plan | Scope/blockers recorded; local mock allowed; palette and real schema not guessed | Sathvik/Mama |
| M1 | Local repo & CI scaffold | Builds on M1 Mac, tests run, synthetic seed, no secrets | Engineer |
| M2 | Auth/context shell | Idle/revoke/cross-tenant/no access tests and device walkthrough | Engineer/Mama |
| M3 | Reporting vertical slice | 3 golden reports, all release reports parity before launch; nested/group/drill, permission tests | Engineer/Mama |
| M4 | Sync PoC and real adapter | Signed contract, source impact, duplicates/replay/delete/restore/lag test evidence | ERP dev/engineer |
| M5 | Complete deterministic feature set | Exports/printing/communication/audit/BI feature signoff and mock/live adapter checks | Engineer/Mama |
| M6 | 3 AI experiences + billing | Accuracy/latency/cost benchmark, HITL, ledger concurrency/failure tests | Engineer/Mama |
| M7 | Staging and release gates | Cloud quote and stress test, backup drill, security, store/distribution review | Technical lead |
| M8 | Controlled pilot | Signed UAT, monitored pilot, rollback drill, launch approval | Mama/Sathvik |
All planned. M4 source work may proceed in parallel with M3/M5 using mocks. No artificial fixed five-day delivery schedule.


## Additional milestone exit evidence — revision 1.1
M0: agreed NFR targets, OS/device matrix and provider cost/privacy review plan. M1: protected CI, build profiles, lint/type/unit and scanner reports. M2–M6: feature-specific gate evidence real-device tests where relevant, no leaked tenant data, gold report parity, AI evals and cost/consent. M7: immutable staging build/images, signed Android/iOS release candidates, load/security results and restore RPO/RTO drill, tested alert/rollback, domain HTTPS and privacy/support metadata; actual billing route reviewed before store submission. M8: approved store/enterprise path, limited pilot and rollback triggers, review crash-free/latency/sync/cost before GA. See RELEASE-CHECKLIST. No dates or guarantees implied.
