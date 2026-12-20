# Mobile Decision Register

> Discovery pack file (prompt 1 §15). Every entry is **Unresolved** until the owner answers; the date column is filled at that time. Already-approved project decisions stay in [docs/DECISIONS.md](../DECISIONS.md) and are referenced, not repeated. Ask one question at a time, in priority order.

| ID | Priority | Topic | Current status | Alternatives | Recommendation | Reasoning | Dependencies | Owner decision | Date |
|---|---|---|---|---|---|---|---|---|---|
| MD-01 | 1 | AI scope | Conflict: PRD F12 + #07/#08 include AI (M6); the 20 Dec prompt says not approved | (a) Keep AI as M6 scope, outside mobile V1 delivery; hide the tab · (b) Remove AI from the PRD · (c) Bring AI forward | **(a)** | Preserves approved work, honours the new instruction, no dead UI | AI file; T19–T23, T30 | — | — |
| MD-02 | 2 | Mobile write workflows (approvals, GRN, verification) in V1? | #04: no direct ERP writes in V1 | (a) V1 read-only; writes post-V1 via ERP commands · (b) Approvals in V1 | **(a)** | Integrity; needs an ERP write contract and approval states first | MD-17 | — | — |
| MD-03 | 3 | Offline data policy | #09 offline lease unresolved | (a) Online-first + time-boxed read cache · (b) Online-only · (c) Broad offline | **(a)** | Field value with bounded risk | OFF-01…10, SEC-05 | — | — |
| MD-04 | 4 | Reporting technology | Not selected | Crystal · DevExpress · Bold · Power BI · Python server PDF · R3 desktop PDF | **POC first**: R3 + Python server PDF, DevExpress fallback | Fit with the Django stack, cost ceiling, .NET 10 desktop | Reporting doc §5-6 | — | — |
| MD-05 | 5 | Where printable PDFs are rendered | Not selected | Server · Desktop (R3) · Client | Desktop (R3) for official documents; server for the rest | Parity of statutory documents | MD-04, MD-21 | — | — |
| MD-06 | 6 | Barcode/QR in scope; label format | Not decided | Now · Post-V1 · Never | Post-V1, after the label spec | Needs canonical ids and the label payload | Desktop developer | — | — |
| MD-07 | 7 | Push notifications: events and provider | Not decided | Expo push service · direct FCM/APNs · none | Decide the events first; provider after a cost/privacy review | No business data in payloads | API-08/09 | — | — |
| MD-08 | 8 | Biometric app lock | Not decided | Off · Optional · Mandatory | Optional, never a password replacement | Convenience with security | SEC-07 | — | — |
| MD-09 | 9 | Tablets and landscape | Portrait-only; iOS tablets allowed | Phone-only · Tablet layout · Landscape on results only | Landscape on results/PDF; tablet two-pane later | Wide reports | app.json | — | — |
| MD-10 | 10 | Backend technology statement in the core documents | Prompt says .NET; repo is Django + FastAPI (#03, #32, #37) | Keep Django/FastAPI · Move to .NET | Keep (approved and built) | Large built and tested base | TRD | — | — |
| MD-11 | 11 | Web ERP / Web Reporting framework | apps/web: React + TS planned, not scaffolded | React + TS for both · Power BI for analytics · other | React + TS; analytics tool decided later | Shares tokens and contracts with mobile | MD-04 | — | — |
| MD-12 | 12 | Device identity fields | Only an optional label exists server-side | Label only · Install id + platform + app version + push token | Full set | Device list, revoke, push, support | API-08 | — | — |
| MD-13 | 13 | Mobile printer models (Bluetooth/thermal) | Not decided | Named models · OS printing only | OS printing in V1; named models via POC | PRD forbids unverified printer claims | Mama | — | — |
| MD-14 | 14 | Attachments / photos storage | R2 preferred candidate, not purchased (#48) | R2 · Azure Blob · none | Decide when a photo feature is approved | **R2 purchase needed** at that point | Purchase approval | — | — |
| MD-15 | 15 | Retention of cached reports, PDFs and drafts on devices | Not decided | Hours / days / until logout | Results 24 h, PDFs 7 days, drafts 30 days (starting proposal) | Lost-device exposure | OFF-07 | — | — |
| MD-16 | 16 | iOS timing | Android first (#71) | — | Keep #71 | Approved | Apple developer account | Selected (#71) | 18 Dec 2026 |
| MD-17 | 17 | Does the Desktop ERP have approval states and a module/screen list we can map? | Unknown | — | Ask the Desktop ERP developer | Required for approvals and an exact mapping | ERP-INTEGRATION-KIT | — | — |
| MD-18 | 18 | Root/jailbreak handling and screen-capture protection | Not decided | Ignore · Warn + audit · Block | Warn + audit; block capture on amount screens | Balance support burden vs risk | SEC-09, SEC-13 | — | — |
| MD-19 | 19 | UI languages | English UI; Hindi/Telugu input for AI | English only · English + Hindi · + Telugu | English V1; decide Hindi UI with Mama | Users' comfort | i18n effort | — | — |
| MD-20 | 20 | Meaning of PageId in the Desktop ERP | Unknown | — | Ask the Desktop ERP developer; never use it as a record id | Sync identity correctness | SYNC-03 | — | — |
| MD-21 | 21 | Is a PDF shown on mobile an official document or a copy? | Unknown | Official · "Copy" watermark | Official only if rendered by the desktop (R3) or with golden parity | GST/legal exposure | MD-05 | — | — |
| MD-22 | 22 | Access token in memory vs SecureStore (doc drift MF-22) | Code: SecureStore | Memory-only · Persisted | Owner/security choice; align the doc | Small security delta | SEC-01 | — | — |

**First question to ask (MD-01, Hinglish for Mama/Sathvik):** "AI features (Speak to ERP, BI assistant, Smart Entry) PRD mein M6 ke liye likhe hain, lekin naye prompt mein 'AI approved nahi' likha hai. Kya hum AI ko M6 ke liye rakhein aur abhi mobile V1 se bahar rakhein (tab bhi chhupa dein)?"
