# Mobile UX Direction Brief and Replit Prototype Prompt (PROPOSED for owner review)

- **Status:** `PROPOSED`. Visual direction only. It does not change functionality and it is not an implementation instruction. Mama's approval of the prototype is the gate; the decisions it locks are listed in section 5.
- **Date:** 22 Dec 2026.

## 1. Principles (from the owner's design rules and our constraints)

1. **Glanceable first.** A textile owner on a phone needs the number, its date and the next action in one look.
2. **One accent colour.** Light premium system (warm off-white background, white surfaces, ink text, hairline dividers). Recommended accent: **Blue `#1566F1`** (trust and institutional, the owner's design system's "Blue" accent). The current project tokens are close to this; the prototype tests it.
3. **Truth is visible.** Every number shows an "as of" time. A saved copy is labelled as one (the CR-11 fix). Errors show what to do next and a support code.
4. **Thumb reach and calm motion.** Primary actions sit in the bottom third. Motion is short (150 to 250 ms) and only explains a change.
5. **No dark patterns.** No fake urgency, no countdowns, no nudges to share or buy. The growth brief (decision of 22 Dec) forbids them.

## 2. Patterns to use (and why)

| Pattern | What it looks like | Why it works on phones |
|---|---|---|
| **Floating bottom pill navigation** | A rounded pill, about 64 pt tall, floating 12 pt above the home indicator. Four tabs: Home, Reports, AI Studio, More. Active tab shows a filled pill with label. Hides on fast scroll down, returns on scroll up. | Thumb reach, clear active state, does not cover content when hidden. I could not confirm from a source that Zepto or Blinkit use exactly this; the pattern is common in mobile apps. |
| **Contextual floating action pill** | On a report screen, a pill at the bottom reads "Search" (primary) and offers Export and Share as secondary icons. | One primary action per screen, always reachable. |
| **Context chip in the header** | "Company · Branch · FY 2026-27" as a tappable chip; tap opens a context sheet. | Shows who and where the data is from, the way the server does it. |
| **Glanceable hero number** | Large tabular number (for example "Available 12 credits"), small caption with the time it was true. | Owner reads one number and moves on. |
| **Bottom sheets** | Filters, date ranges, share options, context switch. iOS: grabber and swipe down. Android: scrim and back to close. | Keeps the user in place; the platform convention differs and should be honoured. |
| **Date presets as chips** | Today, 7 days, This month, This FY, Custom. | Removes most typing. |
| **Grid and card toggle** | Report results as cards on phones by default; a grid toggle in landscape or on tablets. | Dense grids break at 320 dp; cards keep every value readable at 200% text. |
| **Capture review** | Photo or voice becomes a draft with per-field confidence and a "Review and confirm" screen. Nothing saves until confirmed. | Human review is required for AI-generated drafts (M15). |
| **Skeletons and clear empty states** | Shape-matched skeletons under 300 ms; empty states with one next action. | Feels fast without fake content. |
| **Offline banner and saved copy** | A quiet banner: "You are offline. Showing a copy saved at 10:42." | Honest about data age. |

## 3. Visual ingredients

- **Colours:** background `#FAFAF8`, surface `#FFFFFF`, surface-2 `#F4F4F2`, text `#0F0F0F`, muted text 70% and 40% ink, hairline `rgba(0,0,0,0.07)`. Status colours from the design system (pass `#2D6A3F`, warn `#8B5E14`, fail `#8B2020`). Never pure black text.
- **Type:** headings in Space Grotesk (or Geist); body in the system font; all numbers tabular (`font-variant-numeric: tabular-nums`). Never Inter or Roboto for headings.
- **Scale:** title 26 to 28, section 18 to 20, body 16, label 13. Body must keep scaling to 200%.
- **Shape:** card radius 12 to 16; pill radius full; touch targets at least 44 pt (iOS) and 48 dp (Android).
- **Motion:** spring for sheets, fade and slide for screen changes, nothing looping. Respect reduced-motion.

## 4. Checks every screen must pass before Mama sees it

- Confidence, relief, ambition and delight: at least 3 of 4 (design rule).
- Works at 320 dp width and 200% text without clipping.
- Every state drawn: loading, empty, error, offline, saved copy.
- Contrast passes WCAG 2.2 AA; labels are readable by a screen reader.

## 5. Decisions Mama locks in with the prototype

1. The accent colour (recommend Blue).
2. The floating pill navigation, with its four tabs.
3. Cards by default for report results; grid on larger screens.
4. Capture review as a required step.
5. Which report screen is the first one to build.

## 6. Replit prototype prompt (copy into Replit)

```text
Build a clickable visual prototype of a mobile ERP app for textile business owners in India, shown as two phone frames side by side: an iPhone frame (393 x 852) and an Android frame (412 x 915). It is a design prototype with sample data only. It must not call any server.

TECH: React + TypeScript + Vite. Plain CSS variables for tokens. lucide-react for icons. framer-motion for sheet and screen transitions. Google Fonts: Space Grotesk for headings. No other dependencies.

TOKENS (use CSS variables; do not hard-code colours elsewhere):
--bg #FAFAF8; --surface #FFFFFF; --surface-2 #F4F4F2; --ink #0F0F0F; --ink-70 rgba(15,15,15,.7); --ink-40 rgba(15,15,15,.4); --hair rgba(0,0,0,.07); --accent #1566F1 (a switch lets Mama compare with #533AFD); --pass #2D6A3F; --warn #8B5E14; --fail #8B2020.
Numbers use font-variant-numeric: tabular-nums. Never pure black text. Radii: cards 14px, pills full. Touch targets at least 44px.

GLOBAL PATTERNS (build these exactly):
1. Floating bottom pill navigation with four tabs: Home, Reports, AI Studio, More. Pill is 64px tall, floats 12px above the bottom edge (respect a safe-area inset on iOS). The active tab is a filled pill with its label. It hides when the user scrolls down quickly and returns on scroll up.
2. Context chip under the title: "Company · Branch · FY 2026-27". Tap opens a bottom sheet to switch context.
3. Bottom sheets: iOS style (grabber, swipe down to close) on the iPhone frame; Android style (scrim, back gesture closes, rounded top corners) on the Android frame.
4. Skeleton loaders that match the final shape, shown for 300 ms before content.
5. A toggle in the top bar: Light and Dark; a toggle for "Large text (200%)" that scales all text.

SCREENS (all clickable, all with sample data labelled "Sample data"):
A. Sign in: workspace code field, password field (with show and hide), sign-in button, error state "Access denied. Contact your administrator" with a support code.
B. Choose context: company, branch, outlet (optional), financial year as selectable cards; the year defaults to the current one.
C. Home: greeting; a hero card "Receivables outstanding" with a large tabular number, a small "As of 10:42 today" caption, and a bar showing ageing buckets; a row of 3 quick actions (Reports, Ask AI, Capture); "Recently opened" list of reports.
D. Reports list: grouped by category (Sales, Stock, Dyeing, Accounts) with search; favourites row on top; empty state and error state with Retry, selectable from a small debug control at the top of the frame.
E. Report screen: title with "As of" caption; filter chips (date presets: Today, 7 days, This month, This FY, Custom); a "Filters" button opening a bottom sheet with cascading filters (select a party, then a bill); a floating action pill at the bottom reading "Search" with Export and Share icons; results shown as cards (each card: name, two key values, one status chip); a grid toggle that appears in landscape width.
F. Saved copy state: the same report with an offline banner reading "You are offline. Showing a copy saved at 10:42." and an amber status.
G. AI Studio: a fixed input bar above the pill with three segmented options: Ask, Explain, Capture. Show the credit balance as a chip "12 of 15 free credits left". Capture flow: a photo tile opens a Review screen with extracted fields, each with a confidence label (High, Medium, Low), an Edit control, and a "Confirm" button. Nothing saves until Confirm. Show the message "Draft. Review before saving."
H. More: profile, company switch, Devices (list of sample sessions with "Sign out this device" action), Share settings (WhatsApp and Email toggles with the note "Every share needs your approval"), About.
I. Share sheet (from E): options "Share by WhatsApp" and "Share by email" only; show a confirmation step "Review what will be sent" before anything is sent (simulated only).

STATES: every screen must have loading, empty, error and offline versions reachable from the debug control.

DESIGN RULES (must hold):
- No dark patterns: no countdowns, no fake urgency, no nudges to invite people.
- Text must not clip at 320 px width or with Large text on.
- Each number shows its time.
- Motion is 150 to 250 ms and respects prefers-reduced-motion.

REVIEW PANEL: a side panel (not part of either phone) with checkboxes for: accent colour chosen, floating pill approved, cards vs grid approved, capture review approved, Android and iOS sheets approved, large text checked, dark mode checked. Store the checkboxes in localStorage and show a "Export decisions" button that downloads a JSON file.

DELIVERABLES: a runnable Replit project, a README with how to run it, and a short list of the screens and states in the README.
Do not copy any other company's logo, name, or brand colours.
```

## 7. After Mama approves

- The approved tokens move into `packages/design-tokens` and the mobile theme. The screens are rebuilt in React Native, not copied from the prototype.
- The prototype does not prove usability or device behaviour. Device checks (NFR N12, N19) still apply.
- Business meaning of the numbers (for example, what counts as receivable) stays with Mama's definitions, not the design.
