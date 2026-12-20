# ISOLUTIONSAI_ERP — Mobile Discovery Pack (index)

Prepared 20 Dec 2026 by Claude in response to two owner prompts: "Mobile Product Discovery, Architecture & Requirements Alignment" and "React Native Mobile Application Technical Audit & Mobile Product Suitability Assessment", including §22–23 Centralized Reporting.

## What this pack is, and what it is not

- It is a **read-only discovery and requirements pack**. No application source, configuration, dependency, database, branch, CI/CD pipeline or deployment was created or changed to produce it.
- It is **not** the six core documents (PRD, TRD, App Flow, Design Brief, Backend Schema/ERD, Implementation Plan). It proposes changes to them in [CROSS_DOCUMENT_IMPACT_ASSESSMENT.md](CROSS_DOCUMENT_IMPACT_ASSESSMENT.md). Nothing in the approved project documents was edited.
- Every recommendation stays **Proposed** until the owner approves it. Nothing here silently becomes an approved requirement.

## Status labels used in every file

| Label | Meaning |
|---|---|
| **Captured** | Stated by the owner (in the two prompts, PRD.md or docs/DECISIONS.md) |
| **Existing** | Seen in the repository, with a file and line reference |
| **Proposed** | Claude's recommendation; not approved |
| **Selected** | Explicitly approved by the owner (only items already approved in docs/DECISIONS.md carry this label) |
| **Unresolved** | Needs an owner decision; see [MOBILE_DECISION_REGISTER.md](MOBILE_DECISION_REGISTER.md) |

Implementation status labels (audit files): *Implemented and verified* · *Implemented, not tested* · *Partially implemented* · *UI-only / mock* · *Planned* · *Missing* · *Broken or blocked*.

## Evidence base

| Item | Value |
|---|---|
| Repository | `iSolutions-V1-Claude-Developer-Pack`, branch `main` at `1b43199`. `origin/main` is one commit ahead (`3c0c64f`), and that commit changes only `docs/ERP-INTEGRATION-KIT.md`, so all mobile and backend evidence is identical. |
| Open pull requests | **Not inspected.** Session notes say report-engine APIs (T08–T11) and scheduled sync (T13d) sit in open, unmerged PRs. They are **not** counted as Existing here. |
| Checks executed | One local run in `apps/mobile` (not CI): `jest` 11 suites, **207/207 passed**; `tsc --noEmit` **exit 0**; `eslint` + `prettier` **0 errors, 1 warning**. Node used was 25.8.1, while the README requires Node 24. No CI/CD pipeline was run. |
| Checks NOT executed | Android/iOS builds, device tests, E2E, load, security scans, PDF rendering, printing, scanning. |
| Desktop ERP (WPF/.NET, SQL Server) | **Not in this repository.** Desktop findings come from PRD and domain docs only. |
| Web ERP / Web Reporting | `apps/web` is **not scaffolded** ([apps/web/README.md](../../apps/web/README.md)). |
| Reporting vendors | Checked against public web sources on 20 Dec 2026; see [REPORTING_ARCHITECTURE_AND_MOBILE_COMPATIBILITY.md](REPORTING_ARCHITECTURE_AND_MOBILE_COMPATIBILITY.md) for verified vs unverified claims. |

## Deliverable map (both prompts → files)

| # | Requested deliverable | File |
|---|---|---|
| P1-16, P2 exec | Executive Summary (+ Final Assessment Q1–13) | [EXECUTIVE_SUMMARY.md](EXECUTIVE_SUMMARY.md) |
| P1-1 | Mobile Product Discovery Report (module discovery, mobile-specific features) | [MOBILE_PRODUCT_DISCOVERY_REPORT.md](MOBILE_PRODUCT_DISCOVERY_REPORT.md) |
| P1-2 | Mobile Technical Audit | Files P2-1 to P2-9 below together form the technical audit |
| P2-1 | MOBILE_PROJECT_OVERVIEW.md | [MOBILE_PROJECT_OVERVIEW.md](MOBILE_PROJECT_OVERVIEW.md) |
| P2-2 | MOBILE_ARCHITECTURE_AUDIT.md | [MOBILE_ARCHITECTURE_AUDIT.md](MOBILE_ARCHITECTURE_AUDIT.md) |
| P2-3 | MOBILE_SCREEN_INVENTORY.md | [MOBILE_SCREEN_INVENTORY.md](MOBILE_SCREEN_INVENTORY.md) |
| P2-4, P1-6 | API Integration Audit + Mobile API and Backend Requirements | [MOBILE_API_INTEGRATION_AUDIT.md](MOBILE_API_INTEGRATION_AUDIT.md) |
| P2-5, P1-7 | Auth/Security Audit + Mobile Authentication and Security Requirements | [MOBILE_AUTH_SECURITY_AUDIT.md](MOBILE_AUTH_SECURITY_AUDIT.md) |
| P2-6, P1-8 | Database/Offline Audit + Mobile Database and Offline Requirements | [MOBILE_DATABASE_OFFLINE_AUDIT.md](MOBILE_DATABASE_OFFLINE_AUDIT.md) |
| P2-7, P1-9 | Sync Readiness + Cross-Platform Synchronization Requirements | [MOBILE_SYNC_READINESS.md](MOBILE_SYNC_READINESS.md) |
| P2-8, P1-10 | Mobile Device Capabilities Assessment | [MOBILE_DEVICE_CAPABILITIES.md](MOBILE_DEVICE_CAPABILITIES.md) |
| P2-9, P1-11 | Testing/Release Audit + Mobile Testing and Release Requirements | [MOBILE_TESTING_RELEASE_AUDIT.md](MOBILE_TESTING_RELEASE_AUDIT.md) |
| P1-5 | Mobile UX and Navigation Recommendations | [MOBILE_UX_NAVIGATION_RECOMMENDATIONS.md](MOBILE_UX_NAVIGATION_RECOMMENDATIONS.md) |
| P1-3, P2-11 | Mobile Feature Suitability Matrix | [MOBILE_FEATURE_SUITABILITY_MATRIX.md](MOBILE_FEATURE_SUITABILITY_MATRIX.md) |
| P1-4, P2-12 | Desktop-to-Mobile Feature Mapping | [DESKTOP_TO_MOBILE_FEATURE_MAPPING.md](DESKTOP_TO_MOBILE_FEATURE_MAPPING.md) |
| Owner request (20 Dec) | All AI features discussed, as requirements | [MOBILE_AI_FEATURES_REQUIREMENTS.md](MOBILE_AI_FEATURES_REQUIREMENTS.md) |
| P1-12, §22 | Reporting Architecture and Mobile Compatibility | [REPORTING_ARCHITECTURE_AND_MOBILE_COMPATIBILITY.md](REPORTING_ARCHITECTURE_AND_MOBILE_COMPATIBILITY.md) |
| P1-13 | Cross-Document Impact Assessment | [CROSS_DOCUMENT_IMPACT_ASSESSMENT.md](CROSS_DOCUMENT_IMPACT_ASSESSMENT.md) |
| P2-10 | MOBILE_GAPS_AND_RECOMMENDATIONS.md (finding register, Groups A–C) | [MOBILE_GAPS_AND_RECOMMENDATIONS.md](MOBILE_GAPS_AND_RECOMMENDATIONS.md) |
| P1-14 | Mobile Product Recommendations (Groups A–E, per-feature cards) | [MOBILE_PRODUCT_RECOMMENDATIONS.md](MOBILE_PRODUCT_RECOMMENDATIONS.md) |
| P1-15 | Mobile Decision Register | [MOBILE_DECISION_REGISTER.md](MOBILE_DECISION_REGISTER.md) |

## Suggested reading order

1. EXECUTIVE_SUMMARY → 2. MOBILE_DECISION_REGISTER (what needs your answer) → 3. MOBILE_FEATURE_SUITABILITY_MATRIX → 4. MOBILE_PRODUCT_RECOMMENDATIONS → 5. REPORTING_ARCHITECTURE_AND_MOBILE_COMPATIBILITY → 6. MOBILE_AI_FEATURES_REQUIREMENTS → 7. CROSS_DOCUMENT_IMPACT_ASSESSMENT → the audit files as reference.
