# Mobile UX and Navigation Recommendations

> Discovery pack file. All items are **Proposed** unless marked. Production UI/UX is a dedicated later workstream (DECISIONS #72); these recommendations are input to it, not changes to screens now. Approved visual decisions (#47, #56, #57, #60) are preserved.

## 1. Navigation architecture

| Topic | Existing / Captured | Recommendation |
|---|---|---|
| Top level | Four bottom tabs Home, Reports, AI Studio, More (PRD "Mobile-first UX"; DECISIONS #12; `apps/mobile/app/(tabs)/_layout.tsx:152-185`) | Keep bottom tabs: thumb reach, 3–5 destinations, the iOS/Android norm. If AI is out of scope (MD-01), replace AI Studio with **Inbox** (notifications + approvals) or hide the tab. Never show a disabled tab in a shipped build (UX-DESIGN: "No fake enabled buttons") |
| Context | Context header bar with company/branch/outlet/FY; switching returns to selection | Keep it always visible; tap opens a bottom sheet to switch; show the FY prominently because financial numbers depend on it |
| Reports depth | UX-DESIGN §3–6: groups → report → filters → Search → summary → grid → drill sheet | Stack inside the Reports tab: Library → Report (filters + Search) → Results → Drill (bottom sheet) → Document (PDF). Keep a back stack; preserve opened reports per context (UX-DESIGN §4) |
| Deep links | `isolutions-erp://` scheme | Route notifications straight to Report / Approval / Document, with auth and context checks first |
| Tablet | `supportsTablet: true`, portrait only | Tablet: two panes (library or filters on the left, results on the right). Allow landscape on report results and PDF only (MD-09) |

## 2. Screen hierarchy

```
Login → Org setup (first run) → Context selection → Tabs
  Home: freshness banner · KPI cards · favourites · recents · alerts
  Reports: search box · Favourites (expanded) · Recents (collapsed) · Groups (collapsed)
     └ Report: filter form (manifest-driven) · Search · Summary cards · Results list/grid · Drill sheet · Outputs (PDF/Excel/Share/Print)
  Inbox (if approved): notifications · approvals
  More: profile · context · signed-in devices · sync status · theme · language · help · sign out · sign out all
```

## 3. Report results on a phone (do not force desktop grids)

| Desktop pattern | Mobile pattern |
|---|---|
| Wide grid with 20+ columns | **Card list** by default: 2–4 key columns chosen in the manifest (`mobilePrimaryColumns`), with a tap to expand; optional horizontal grid mode with frozen first column for power users |
| Column resize, reorder, freeze, hide | Column chooser sheet: show/hide + order; freeze first column only. Independent resets (no Reset All, DOMAIN-REPORTING) |
| Group-by panels | Chips for group-by dimensions; grouped sections with subtotals |
| Nested piece detail | Drill sheet listing each actual piece with quality, design, colour and metres together (DOMAIN-REPORTING nested aggregation) |
| Page navigator | Infinite scroll on cursor pages with a "Page x of y / records n" footer |
| Date pickers | Quick ranges (Today, This week, This month, This FY, Custom) per manifest; FY boundary guard |

## 4. States, feedback and indicators

| State | Rule |
|---|---|
| Before Search | "Records dekhne ke liye Search dabayein." (Captured copy, DOMAIN-REPORTING) |
| Loading | Skeleton for layout; "Searching…" on the button; repeat taps disabled |
| Empty | "Selected filters ke liye koi record nahi mila…" (Captured) |
| Error | Message + Retry + support code; keep the previous authorized results visible (Captured) |
| Offline | Global banner "Offline: showing data as of <time>"; actions that need the network are disabled with a reason |
| Sync status | Home banner when data is older than the threshold; More → Sync status shows the last sync per company |
| No permission | Explain and offer to switch context; never a blank screen |

## 5. Forms and input
Manifest-driven filter forms; native pickers for short lists and searchable sheets for long lists (parties, qualities); numeric keypad for amounts and quantities; preserve leading zeros in ids; the keyboard never covers the Search button (Android `softwareKeyboardLayoutMode: resize` is already set, app.json:15).

## 6. Accessibility and internationalization
44 pt (iOS) / 48 dp (Android) touch targets; labels on every icon button (already practised in the tabs); support font scale up to 200% without clipping; colour never the only signal (e.g. negative balances also get a minus sign); Indian number grouping (1,23,45,678.00) and ₹ formatting; English UI with Hindi/Telugu voice and text input supported (UX-DESIGN design-system line). UI language beyond English is an owner decision (MD-19).

## 7. Data visualization
KPI cards with value, change and as-of time; at most one chart per card; bar and line charts only on phones; tap a chart point to drill into the report; numbers always come from deterministic summaries (PRD F11), never from AI prose.

## 8. Shared vs platform-specific design elements

| Shared across Desktop, Web, Mobile | Mobile-specific | iOS vs Android differences (via `platform.ts`, DECISIONS #58) |
|---|---|---|
| Design tokens (palette #57, typography, spacing), report terminology, status colours, icons (Lucide), copy and error messages, report definitions and summary formulas | Bottom tabs, bottom sheets, card lists, pull-to-refresh, haptics, share sheet, camera/scan | Back gesture vs system back button; date picker style; elevation vs shadow; status bar; notification permission timing |
