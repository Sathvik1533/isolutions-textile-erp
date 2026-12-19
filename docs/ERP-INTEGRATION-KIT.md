# ERP integration kit: what we need, from whom, and by when

Written for: Sathvik, Mama and the Desktop ERP developer. Plain English. Drafted 18 Dec 2026.

## 1. The idea in one minute
We are not waiting for the Desktop ERP. The cloud side is built so the ERP **plugs in later without changing the mobile app or the API**:
- The app and API speak a **canonical format** (stable ids, tenant, company, branch, outlet, financial year, decimal strings, UTC times). Nothing in the app knows an ERP table or column name.
- A **versioned mapping** per ERP schema version turns ERP records into that canonical format. A new schema is a new mapping, not a rewrite.
- A **connector** runs next to the ERP, sends typed changes outward over HTTPS and never opens a public SQL port.
- The **sync engine** (T13a, being built on synthetic data) handles batches, checkpoints, duplicates, retries and reconciliation.
- **Reports are manifests** over approved data sources with parameterized queries, so a new report is data, not a new screen.

So the only things we truly wait for are **facts about the real ERP**. The most useful trick: **we publish our contract and the ERP developer builds the export to match it** (contract-first), instead of waiting for them to design anything. The detailed contract already exists: [reference/DESKTOP-ERP-INTEGRATION-CONTRACT-V1.md](../reference/DESKTOP-ERP-INTEGRATION-CONTRACT-V1.md) (parts A1 to A11 and section 17), with the rules in [DESKTOP-SYNC.md](DESKTOP-SYNC.md). This kit says what to deliver first.

## 1b. What the mobile app does, and what each feature needs from the ERP (feature-first)
Read this first if you are the ERP developer or their AI assistant. The mobile app (React Native, one codebase for Android and iOS) is a **dynamic reporting app**: it never touches ERP tables and never runs free SQL. Each screen below shows what the user sees and which ERP facts or data it needs. **If a feature is not in this table, we do not need that data.** Nothing here blocks us today: every feature is built and tested on invented data first, and the real ERP data replaces it later through a mapping.

| # | Mobile feature (screen) | What the user sees | What we need from the ERP | ERP-side work | Needed for real data by |
|---|---|---|---|---|---|
| 1 | **Sign in** | Username and password, generic errors, 15-minute idle logout | A way to verify a username and password; whether a user is active; a signal when a password changes or a user is deactivated | Credential verifier we can call; `credential_version`; deactivation event | M4 (mock until then) |
| 2 | **Choose organization context** | Company, then Branch, then Outlet, then Financial Year; options auto-select when only one is allowed | Company, branch, outlet and financial-year masters; which user may use which; each company's year start; whether outlets apply | Master data export plus user-scope tables | M3 to M4 |
| 3 | **Report library** | Report groups and names, favourites, recent reports; a new report appears with no app update | Report definitions: group, name, order, filters, columns, summaries, and who may see each report | The report `.ini` and `.sql` files (three samples first) | M3 |
| 4 | **Filters, Search and result grid** | Filters, then a Search button, summary cards and a scrollable grid with sorting, grouping and paging | The data behind the first ten reports (stock, inward, outward, dispatch, outstanding, sales and purchase ledgers): tables, joins, filter columns, grouping columns | Structure of those tables; queries that page cleanly | M3 (synthetic) to M4 (real) |
| 5 | **Summary cards, totals and charts** | Totals, averages, comparisons | Exact totals rules: rounding, tax, which document states count (posted only, or drafts too) | Written rules checked by the accountant | M3 |
| 6 | **Piece-wise drill** (mandatory) | Tap a line to see each piece with quality, design, colour and metres; example 5 pieces totalling 534.25 m | Per piece: a stable piece id, quality, design, colour, metres, lot, shade, GSM, width, party; one document line holds many pieces | Piece table and its link to the document line | M3 to M4 |
| 7 | **Export, share and print** | Excel, PDF and print with chosen columns | Same data plus paper and layout defaults; the list of printer models you support | Layout and printer facts | M5 |
| 8 | **Favourites, recents, grid preferences** | Saved per user and company, same on every device | Only stable user and company ids (the cloud stores the rest) | Nothing beyond stable ids | M3 |
| 9 | **Live permission changes** | A removed permission closes the affected tabs at once | An event whenever a user, role or report permission changes or a user is deactivated | Permission-change events (`permission epoch`) | M4 |
| 10 | **Freshness and sync status** | "Updated at" time, pending and offline state | Last change time per company, connector heartbeat | Heartbeat from the connector | M4 |
| 11 | **Smart Entry** (later) | Photo or voice becomes a draft entry that the user edits and approves; nothing is written to the ERP in V1 | Which document types can be drafted, field rules and validations | Document templates and validation rules | M6 |
| 12 | **Ask the ERP and business assistant** (later) | Natural-language questions answered from the same approved reports | Plain-language meaning of fields and terms (English, Hindi, Telugu names) | A short glossary | M6 |

**Smallest useful build order for the ERP side** (stop at any phase; each one makes more of the app real):
- **Phase A, first real screens:** masters (company, branch, outlet, financial year, party, quality, design, colour), users with their scopes, and three report definitions with their SQL.
- **Phase B, real numbers:** documents and pieces for stock inward, outward and dispatch, with the piece detail and the rounding rules.
- **Phase C, live updates:** outbox or Change Tracking so changes flow to the cloud (this is the longest lead item; schedule it early).
- **Phase D, real sign-in and live permissions:** the password verifier and the permission-change events.
- **Phase E, control only:** read and control commands. Business writes from the cloud stay disabled in V1.
Start from the report your clients open every day.

## 2. What we need from the Desktop ERP developer (priority order)
No real client data anywhere, ever: schemas, rules and invented sample rows only. No passwords or keys in chat or email.

| # | Deliverable | Format | Why we need it | Needed by | Unblocks |
|---|---|---|---|---|---|
| E1 | Are ids GUIDs or integers; can an integer id be reused or renumbered (D-ID-01) | 3 lines | Stable entity ids decide every key in the cloud | Now | Canonical DTOs, T12 |
| E2 | Agree the split of work: outbox, Command Host, credential verifier, composite keys, `credential_version` (D-05) | 30-minute call and a written summary | We must not build what they will build, or the reverse | Now | T13b, T14 |
| E3 | Rounding and tax rules in writing, checked by the accountant (D-24); SQL Server versions and editions at the first clients (D-13) | One page | Money must match to the paisa | Now | Golden totals (T10, T18) |
| E4 | Do any approved reports need unposted drafts (D-07); meaning of posted, revised, cancelled, draft | Short table | Report totals depend on it | Now | Report engine rules |
| E5 | **Schema export, structure only**: `CREATE TABLE` scripts, keys, relationships, and an ER diagram for the tables behind the first reports; stored procedures and views used by those reports; existing triggers, Change Tracking or truncate use (D-14) | `.sql` file plus a diagram | The mapping cannot be written without it | By M3 | T12 mapping |
| E6 | **Three real report definitions** (`.ini` and `.sql`) and the structure of the `.ini` (D-12) | Files, with invented parameters | Proves the manifest can express your reports | By M3 | T07, report importer |
| E7 | How the current password check works: where it lives, how to call it, how lockout works, how a password change or deactivation is detected (D-21) | Description plus the call signature, never a password | Replaces `MockErpVerifier` | By M3 | T12, T14 verifier |
| E8 | **Ten invented sample documents** per main document type (for example invoice, inward, dispatch) as JSON or CSV exactly as your ERP would export them, including one cancelled and one revised document and the five-piece fixture (534.25 metres) | Files | Our parity tests compare your numbers with ours | By M4 | T13b, golden fixtures |
| E9 | Outbox table design and the posting service plan (section 6 of the contract); Change Tracking plan (section 7) | Short design | The ERP to cloud direction | By M4 | T13b |
| E10 | Command Host plan: only read and control commands in V1 (section 8) | Short design | The cloud to ERP direction, writes stay disabled | By M4 | T14 |
| E11 | How the connector will be installed, updated and rolled back on a client machine (section 15); what source impact is acceptable (CPU, locks, hours) | Short note | Operations and safety | By M4 | T13b, T24 |
| E12 | Your sign-off on the contract (design approval, not production readiness) | Signature block | Freezes Part A | Before M4 starts | Everything under M4 |

Order of effort: E1 to E4 are a day of conversation. E5 to E7 are a day or two of export work. E8 to E12 take longer and can follow the desktop billing work.

## 3. What we need from Mama (product and business decisions)
| # | Item | Why | Needed by |
|---|---|---|---|
| M1 | Confirm how a user identifies the organization at first use (decision D12; Sathvik's recommendation: organization set up once on the device, then username and password) | Decides sign-in design for every client | Before T05.4 is locked |
| M2 | The password-reset route behind the help line ("Need help signing in? Contact your company administrator.") | The login help promise must be true | Before release |
| M3 | The supported phones and OS versions (device matrix, D6) and the languages needed (English, Hindi, Telugu terms) | Decides what we test on and what fonts we need | By M3 |
| M4 | The first ten reports in priority order, with the exact filters, columns and summaries each client sees | Drives T07 to T10 | By M3 |
| M5 | The permission model per client: roles, who sees which company, branch, outlet and report | Reconciles the provisional grants table with reality | By M3 |
| M6 | Financial-year rules per client (April to March, January to December, others) and whether outlets apply | Both are organization settings (DECISIONS #64) | By M3 |
| M7 | Approval to use representative real or anonymized data, and who reviews privacy (DECISIONS #50) | Real data needs a privacy review first | Before M4 data is loaded |
| M8 | Two or three pilot clients and a UAT group, with dates | UAT and pilot (M8) need real people | By M6 |
| M9 | The logo (when designed) and final wording sign-offs | Branding | Anytime, not blocking |

## 4. What we give them
- The canonical format and the full contract (sections 1 to 14), already written.
- A **fake ERP source** from our sync engine (T13a), so the ERP developer can test their export against our ingest before the real schema is wired.
- Fixed fixtures and expected totals (section 16 of the contract) to prove parity.
- A weekly 30-minute review of answers, kept short: only the open rows above.

## 5. Message to send to the Desktop ERP developer (copy and paste)
```text
Hi, this is for the Desktop ERP side of iSolutions.aiii. We are building the cloud, mobile and web side so it plugs into your ERP without waiting for it: our app and API use one canonical format, and a versioned mapping plus a small connector on your side turns your ERP data into it. You do not need to change your design to suit us; we need facts about it, and later we ask you to export in our format.

The mobile app is a dynamic reporting app (sign in, choose company, branch, outlet and year, pick a report, filter, Search, summary and grid, drill into pieces, export). docs/ERP-INTEGRATION-KIT.md section 1b lists each app feature and the exact ERP data it needs, so you can build only what the app uses first, starting from the report your clients open every day.

Please send, in this order (invented sample rows only, never real client data, never passwords):
1. Are your ids GUIDs or integers? Can an integer id ever be reused or renumbered?
2. SQL Server versions and editions at the first clients; your rounding and tax rules in one page (ideally checked by the accountant); whether any approved report needs unposted drafts; the exact meaning of posted, revised, cancelled and draft.
3. A 30-minute call to agree who builds what: the outbox, the command handler (read and control only, no business writes), the password check, composite keys and `credential_version`.
4. Structure-only SQL scripts (CREATE TABLE, keys, relationships) and an ER diagram for the tables behind the first reports, plus the stored procedures and views they use, and any triggers, Change Tracking or TRUNCATE in the schema.
5. Three real report definitions (.ini and .sql) and a short description of the .ini structure.
6. How the current password check works (where it lives, how it is called, how lockout works). A description and call signature only.
Later, ten invented sample documents per main document type exactly as your ERP would export them (include one cancelled, one revised, and the five-piece 534.25 metre fixture), and a short design for the outbox and the connector installation.

Our contract is in the repository under reference/DESKTOP-ERP-INTEGRATION-CONTRACT-V1.md and docs/ERP-INTEGRATION-KIT.md. Please tell us which parts you would change.
```

## 6. Message to send to Mama (copy and paste, short)
```text
Mama, to keep development moving without waiting for the Desktop ERP we need these decisions from you: (1) confirm that each client's organization is identified once when the app is first set up, then users sign in with username and password; (2) how a user resets a password; (3) the phones and Android and iOS versions we must support, and which languages; (4) the first ten reports in priority order with their filters, columns and totals; (5) the roles and who may see which company, branch, outlet and report; (6) each client's financial-year start month and whether outlets apply; (7) permission to use representative or anonymized data after a privacy review; (8) two or three pilot clients and a UAT group with dates. The logo can wait.
```

## 7. Prompt for the Desktop ERP developer's own AI assistant (optional)
Paste this into the assistant that has access to the ERP project. It tells the assistant what the mobile app is and what to document, and it must never output real data.
```text
WHAT WE ARE BUILDING. A mobile app (React Native, Android and iOS) and a cloud service for a textile ERP. The app is a dynamic reporting app: the user signs in with a username and password, chooses company, then branch, then outlet, then financial year, opens a report from a library, sets filters, taps Search, sees summary cards and a scrollable grid, drills into the individual pieces of a document line (quality, design, colour, metres), and can export or print. A cloud connector next to this ERP's SQL Server sends typed changes outward over HTTPS; the app never reads ERP tables and never runs free SQL. SQL Server stays the source of truth. We need FACTS about this ERP so we can map it to our canonical format. We are NOT asking you to change the ERP.

RULES. Work only from the schema, code and reports in this project. NEVER include real client data, names, phone numbers, real amounts, passwords or connection strings; use invented examples. If something is unknown write UNKNOWN and add it to Open questions; do not guess.

OUTPUT. One Markdown file, ERP-FACTS.md.
Part 1, per mobile feature. For each feature below write: exists in this ERP (yes, partly, no); the tables, views, stored procedures, forms or reports involved; the columns that matter; and notes.
  1. Sign in: how a username and password are verified (routine name and signature only); how lockout, password change and deactivation work.
  2. Organization context: where company, branch, outlet and financial year are stored; how each company's year start is defined; which users may use which company, branch and outlet; whether outlets exist for every client.
  3. Report library: the list of reports, their groups and order, and where per-user report permissions live.
  4. Filters and grid: for the ten most used reports (stock, inward, outward, dispatch, outstanding, sales and purchase ledgers or the closest equivalents) list tables, joins, filters, columns and grouping options; attach the .sql and .ini files with invented parameter values.
  5. Totals: how totals, averages, rounding and tax are computed; which document states count (draft, posted, revised, cancelled).
  6. Piece-wise detail: how pieces are stored per document line and one invented example whose pieces sum to 534.25 metres with quality, design, colour, lot, shade, GSM, width and party.
  7. Export and print: layout and paper defaults and the printer models supported.
  8. Permissions changes: where roles and report permissions change and whether anything records the change time.
  9. Change tracking: existing triggers, Change Tracking, TRUNCATE use, retention, SQL Server version and edition.
Part 2, identity and rules. For every main entity (party, item or design, quality, colour, document header, document line, piece): table, primary key type (GUID or integer), whether ids can be reused or renumbered, business key. Decimal scale, rounding, tax, units (metres, kilograms, pieces), time zone and date columns. Document lifecycle and whether deletes are soft or hard.
Part 3, structure only: a CREATE TABLE script (no data) for every table the first ten reports touch.
End with "Open questions" for the project owner.
```

## 8. Rules that keep this safe
Public repository: invented data only, no names, emails or credentials. Real data enters only through the approved ingestion path after a privacy review (DECISIONS #50). The ERP developer does not alter the production schema or install triggers for us without a signed plan. Signing the contract approves the design only; it proves nothing works until the fixtures pass.

## 9. Setting up the ERP developer's Claude once, so nobody explains it again
Give the ERP developer this whole file. His Claude can read it directly. The goal is a **one-time setup** in his ERP project; after that, every new session starts already knowing the purpose and the rules, and he types one command.

### 9.1 If he uses Claude Code (terminal or VS Code)
1. Copy this whole kit into his ERP project as `erp-handoff/ERP-INTEGRATION-KIT.md`.
2. Create `CLAUDE.md` in the ERP project root (Claude Code reads it at the start of every session):
```markdown
# iSolutions integration handoff (read this first, every session)
We are documenting this ERP for a cloud and mobile integration. Read erp-handoff/ERP-INTEGRATION-KIT.md (sections 1, 1b, 2 and 7) before doing anything.
Rules: never output real client data, names, phone numbers, real amounts, passwords or connection strings; use invented examples; write UNKNOWN instead of guessing; never change the ERP schema or code for this task; work read-only.
Task: produce the handoff files listed in section 9.3 of the kit. If erp-handoff/ERP-FACTS.md already exists, read it, report which parts are missing, and continue from there. Ask the ERP developer one short question when a fact cannot be found in the project.
Done means every file in 9.3 exists and every open question is listed in OPEN-QUESTIONS.md.
```
3. Create the command file `.claude/commands/erp-facts.md`:
```markdown
---
description: Produce or continue the iSolutions ERP handoff files
---
Follow CLAUDE.md. Read erp-handoff/ERP-INTEGRATION-KIT.md sections 1b, 2 and 7. Check which files in erp-handoff/ already exist, tell me what is done and what is missing, then produce the next missing part. Write FILES, not chat text. Never include real data. End with the list of open questions for me.
```
4. From then on, each new session: open the project and type **`/erp-facts`**. Nothing else to explain.

### 9.2 If he uses the Claude app on the web or desktop
Create a Project named "iSolutions ERP handoff". Upload this kit file as Project knowledge. Paste the text of the `CLAUDE.md` above into the Project instructions. Every new chat inside that Project starts with the context; he types "Run the iSolutions handoff task" and continues. Ask Claude to produce each result as a downloadable `.md` file.

### 9.3 What his Claude must produce (files, not chat text)
Put everything in one folder, `erp-handoff/`:
| File | Content |
|---|---|
| `ERP-FACTS.md` | The facts from section 7 (parts 1 to 3), one section per mobile feature from section 1b |
| `schema/*.sql` | Structure only: `CREATE TABLE`, keys and relationships for the tables behind the first ten reports. No data |
| `reports/` | The three real report definitions (`.sql` and `.ini`) with invented parameter values |
| `samples/*.json` or `.csv` | Ten invented documents per main type, including one cancelled, one revised and the 534.25 metre five-piece example |
| `OPEN-QUESTIONS.md` | Everything marked UNKNOWN, each with a short question for the owner |
Markdown is the preferred format: our Claude can read, compare and extend it. If only chat text exists, paste it into a `.md` file. A PDF or Word file is acceptable only as a last resort.

### 9.4 Before it leaves his machine, and where it goes
1. The ERP developer reads every file once and removes anything real (names, amounts, credentials, connection strings). Claude helps, but a human checks.
2. He sends the folder as a zip to Sathvik through a private channel (not a public place, not a long chat paste).
3. **Keep the real structure out of the public repository.** This repository is public (DECISIONS #17). Real table names, reports and layouts are the client's business and should not be published. Put the folder somewhere private outside the repository (for example a private folder on Sathvik's Mac) until Sathvik decides to make the repository private. Only invented or derived examples (the canonical format, fixtures and the mapping rules in generic form) belong in the repository.
4. Our Claude reads `ERP-FACTS.md`, writes the versioned mapping (T12) and the canonical fixtures, and lists back anything still unclear.

### 9.5 If he needs a second session later
Because `CLAUDE.md` and `/erp-facts` live in his project, a new session needs no explanation. The command reads what already exists in `erp-handoff/` and continues. If he changes his ERP later, he runs `/erp-facts` again and re-sends only what changed.

## 10. Step by step for the ERP developer (with checkpoints)
Do the steps in order. After each step he sends a small **checkpoint** (one or two files). We review it within a day and tell him what we built from it. This way we get useful pieces early and he is never waiting on one giant handoff. Real data is never sent at any step. If anything real appears in a file, stop and remove it first.

| Step | What he does | Time | Checkpoint he sends | What we do with it |
|---|---|---|---|---|
| 0 | Set up his Claude once (section 9) and run `/erp-facts`. It should say what is missing | 15 min | Nothing yet; he confirms it runs | Nothing |
| 1 | **Quick answers** (E1 to E4): are ids GUID or integer and can they be reused; SQL Server versions and editions at the first clients; rounding and tax rules in one page; do reports need unposted drafts; what posted, revised, cancelled and draft mean | 1 to 2 hours | `ERP-FACTS.md` with only part 2 filled | We fix the canonical ids, money and state rules, and reply with questions |
| 2 | **30-minute call** to split the work (E2): who builds the outbox, the command handler, the password check, composite keys and `credential_version` | 30 min | A written summary of who does what (5 lines) | We write the connector and mapping tasks (T13c, T12) against that split |
| 3 | **Masters and users** (phase A): structure-only SQL for company, branch, outlet, financial year, party, quality, design, colour, and for users with their company, branch and outlet scopes | 1 to 2 days | `schema/masters.sql`, `schema/users.sql`, and `ERP-FACTS.md` feature 2 filled | We write the first mapping for organization context and compare it with our provisional tables |
| 4 | **Three reports**: the `.ini` and `.sql` of three real reports, with invented parameters, and which tables and filters each uses (E6) | 1 to 2 days | `reports/` and `ERP-FACTS.md` features 3 to 5 | We turn them into report manifests and check the first report end to end on invented data |
| 5 | **Sign-in and permissions facts** (E7): how the password check works and is called (description and signature only), lockout, password change, deactivation, where report permissions live | Half a day | `ERP-FACTS.md` features 1 and 9 | We design the real verifier that replaces the mock and the permission events |
| 6 | **Documents and pieces** (phase B): structure-only SQL for documents, lines and pieces, plus ten invented sample documents per main type, including one cancelled, one revised and the five-piece 534.25 metre example (E8) | 2 to 3 days | `schema/documents.sql`, `samples/`, `ERP-FACTS.md` feature 6 | We run our parity fixtures: the totals must match to the paisa |
| 7 | **Live updates plan** (E9 to E11, phases C and E): existing triggers, Change Tracking or TRUNCATE use, the outbox design, the command handler plan (read and control only), how the connector is installed, updated and rolled back, and what source load is acceptable | 1 to 2 days | A short design note and `ERP-FACTS.md` features 9 and 10 | We write the connector brief and the replay tests |
| 8 | **Sign-off** (E12): he reads our contract and tells us what he would change; then Sathvik, Mama and he sign the design (design approval only) | 1 hour | The marked-up contract | M4 can start for real |

Rules for every step:
- Work **read-only**. He never changes the ERP schema or code for this.
- Mark anything unknown as `UNKNOWN` and list it in `OPEN-QUESTIONS.md`.
- A step is finished only when its files exist, contain no real data, and he has read them once.
- If a step is blocked, he sends the checkpoint he has with the blocker named, and we move on to the next one.

**What we build while he works, so nothing waits:** the mobile features on invented data (T05.4 and then the report screens), the tenant and permission backend, the sync engine (T13a) and the connector skeleton (T13c) against an invented SQL Server source, and the report engine over registered data sources. His facts replace the invented parts through a mapping.

### The first message to send him (steps 0 and 1 only)
```text
Hi. Please start with two small steps from section 10 of the kit (docs/ERP-INTEGRATION-KIT.md), nothing else yet.
Step 0: set up your Claude once as described in section 9 and run /erp-facts. It should tell you what is missing.
Step 1: write down in erp-handoff/ERP-FACTS.md, part 2 only: are your ids GUID or integer and can an integer id be reused or renumbered; your SQL Server versions and editions at the first clients; your rounding and tax rules (one page, checked by your accountant if you can); whether any approved report needs unposted drafts; and what posted, revised, cancelled and draft mean in your ERP. Invented examples only, no real client data, no passwords.
Send me just that file when it is done (about 1 to 2 hours). I will reply the same day with the next step.
```


## 11. Keeping both sides in step while the ERP is still being built (change notices)
**Why:** the desktop ERP is built in phases. We build the cloud and mobile side now against what is **BUILT** or **PROPOSED** in his specification, and replace the proposals with the real thing as each part is built. To avoid long catch-up conversations, his Claude writes a short **notice** every time something relevant changes, and we answer it the same way. Nothing real is ever in a notice.

### 11.1 The skill for the Desktop ERP developer's Claude (give him this once, like section 9)
Save as `.claude/commands/erp-notice.md` in the ERP repository. He runs `/erp-notice` after finishing a piece of work, and `/erp-notice ask <topic>` when the ERP side needs something from the cloud or mobile side.

```text
You write change notices for the iSolutions cloud and mobile team. Read-only: never change ERP code. Invented examples only.

MODE notice (default): 
1. Read erp-handoff/LAST-NOTICE (commit of the previous notice; if missing, ask for the starting commit). Run git diff and git log from there.
2. Keep only changes that touch: tables, columns, keys, ids; document, piece or report structure; statuses and their meaning; money, quantity, rounding or tax rules; users, sign-in, scopes, permissions; report definitions (.ini, .sql); outbox, triggers, Change Tracking; export or command formats. Ignore the rest and say "nothing relevant" if nothing matches.
3. For each change write: what changed in plain words; status moved from PROPOSED to BUILT (or UNKNOWN to decided); which mobile feature it serves (kit section 1b, features 1 to 12); impact: BREAKING (existing meaning changed), ADDITIVE (new, old unaffected) or INTERNAL; the structure-only SQL delta (CREATE or ALTER, no data); one invented example row; and what we must update (mapping, contract version, fixtures).
4. Add "Needs from you" (questions, each with who answers) and "Not included" (what you did not check).
5. SAFETY SCAN before saving: stop and list the line if you see a real client or party name, phone, GSTIN, password, hash, token, connection string or real amounts. Replace with invented values; never copy real rows.
6. Save as erp-handoff/notices/YYYY-MM-DD-NN.md using this header: Notice number, date, ERP commit, previous commit, overall impact (highest of BREAKING, ADDITIVE, INTERNAL). Update erp-handoff/LAST-NOTICE.
7. Print the paste-ready message below and tell the user to send the file.

MODE ask <topic>: the ERP side needs a decision or help from cloud or mobile (for example a field the app needs, a limit, a format). Write erp-handoff/asks/YYYY-MM-DD-NN.md with: the question in one sentence, why it matters, the options with the effect of each, your recommendation, and what is blocked until answered. Same safety scan.

PASTE-READY MESSAGE (print this, filled in):
"ERP NOTICE <number> from <date>. Impact: <highest>. Summary: <3 lines>. File: erp-handoff/notices/<file>. Needs from you: <list or none>. Please run /resume-development in the cloud repo and tell it to read this file."
```

### 11.2 What we do with a notice (cloud side)
| Step | Who | Action |
|---|---|---|
| 1 | Sathvik | Saves the file outside the repository (`~/Documents/erp-handoff-private/notices/`) and tells Claude the path. Real schema stays private; public repo only gets generalized, invented material |
| 2 | Claude | Reads it, checks the safety scan, classifies each item (BREAKING, ADDITIVE, INTERNAL) and lists what moves from PROPOSED to BUILT |
| 3 | Claude | Updates the mapping and canonical contract only if the change is real (BUILT); bumps the contract version for BREAKING; regenerates fixtures; reconciliation per DECISIONS #66 |
| 4 | Claude | Replies with a short answer: what we changed, what we still assume, and the next questions; the reply is a notice back in the same format |
| 5 | Sathvik | Sends that reply to the Desktop ERP developer. A breaking change that affects an approved screen or report goes to Mama first |

### 11.3 Rules
- A mapping entry keeps a source status: `proposed`, `built` or `verified` (verified means regenerated from real exports and reconciled). Only `verified` may be described as working with the ERP.
- Our screens, API and reports never use his table names; only the mapping and connector do.
- Drafts are never in a notice's data samples and never leave the desktop.
- If a notice is late or silent, we keep building on the last known status and say so in the board.

### 11.4 Make it automatic: the reminder fires by itself (tested)
A saved instruction ("remember to run /erp-notice") is only a hint; Claude can forget it. A **hook** is run by the tools themselves, so it cannot be forgotten. Two small hooks use one script:
1. **After every `git commit`** the script prints "ERP NOTICE DUE" in his terminal if a relevant file changed since the last notice.
2. **At the start of every Claude Code session** the same script tells Claude, so Claude says it in its first reply and offers to run `/erp-notice`.
The script is read-only, costs nothing (no AI call), stays silent when nothing relevant changed, and never fails a commit. It also sees staged and modified files, not only committed ones.

What stays manual on purpose: **sending**. The notice contains his real table structure, so he reads it once and sends it privately. Nothing leaves his machine by itself.

**Install once** (the Desktop ERP developer's Claude can do it; about 5 minutes):
1. Save the script below as `erp-handoff/hooks/notice-check.js`.
2. Add to `.claude/settings.json` (merge with what is there):
```json
{ "hooks": { "SessionStart": [ { "hooks": [ { "type": "command", "command": "node erp-handoff/hooks/notice-check.js claude" } ] } ] } }
```
3. Create `.git/hooks/post-commit` with these two lines (on Windows, Git for Windows runs it):
```sh
#!/bin/sh
node erp-handoff/hooks/notice-check.js terminal || true
```
4. After he sends a notice, `/erp-notice` already moves `erp-handoff/LAST-NOTICE`, which silences the reminder until the next relevant change.
5. Adjust the `RELEVANT` list in the script if his folders differ from the ones in his repository today.

```js
#!/usr/bin/env node
// Prints a reminder when files that matter to the cloud/mobile team changed since the last notice.
// Usage: node erp-handoff/hooks/notice-check.js [terminal|claude]. Read-only; never fails the caller.
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const mode = process.argv[2] || 'terminal';
try {
  const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
  const lastFile = path.join(root, 'erp-handoff', 'LAST-NOTICE');
  if (!fs.existsSync(lastFile)) process.exit(0);
  const last = fs.readFileSync(lastFile, 'utf8').trim();
  // committed changes since the last notice plus tracked or staged uncommitted changes
  const names = execFileSync('git', ['diff', '--name-only', last], { cwd: root, encoding: 'utf8' })
    .split('\n').filter(Boolean);
  const RELEVANT = [
    /^database\//, /\.sql$/i, /\.ini$/i,
    /^src\/[^/]+\.Domain\/Entities\//, /^src\/[^/]+\.Contracts\//,
    /\/Persistence\/Configurations\//, /\/Authentication\//, /\/Security\//,
  ];
  const hits = names.filter((n) => RELEVANT.some((r) => r.test(n)));
  if (hits.length === 0) process.exit(0);
  const list = hits.slice(0, 8).join(', ') + (hits.length > 8 ? ' ...' : '');
  const msg = `ERP NOTICE DUE: ${hits.length} relevant file(s) changed since ${last}: ${list}.`;
  if (mode === 'claude') {
    console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: 'SessionStart',
      additionalContext: msg + ' Tell the user in your first reply, and offer to run /erp-notice now. The notice file must be reviewed by the user and sent privately; never send it yourself.' } }));
  } else {
    console.error(msg + ' Run /erp-notice in Claude, review the file, then send it privately.');
  }
} catch (e) { process.exit(0); }
```

**Optional later (not recommended yet):** a hook can also start `claude -p "/erp-notice"` by itself so a draft notice is waiting. We skip it for now: it spends his usage silently, and a draft nobody reviewed is the one that could carry real data by mistake.
