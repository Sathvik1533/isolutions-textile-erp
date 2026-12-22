# Premium Screen Spec (UI/UX dedicated workstream: PROPOSED, not implemented)

- **Status:** layout and ingredients decided now (22 Dec 2026). Real content, final spacing and motion wait for the real backend and the NFR gates. Agents do **not** build from this file until the owner starts the UI/UX workstream.
- **Why decide now:** the design needs data the backend must provide: an "as of" time on every number, saved-copy state, credit balance, approval status. Those requirements shape the API, so they are listed here.
- **Reviewed:** Lovable mobile screens (10) and Stitch ISOLUTIONSAI screens (about 15), from screenshots only, 22 Dec 2026.

## 1. What the reviewed sets get wrong (fix list)

| Problem | Seen in | Fix |
|---|---|---|
| Body font is Inter | Stitch design-system page ("Body MD Inter") | Breaks our font rule. System font for body, Space Grotesk for headings. |
| Equal-weight tiles and grids | Stitch Home (8 quick actions), Lovable Home (3 equal tiles) | One hero per screen; one primary action; the rest in a single compact row |
| Action pill collides with tab pill | Stitch Inventory, Reports | One bottom system only: the tab pill, plus one contextual action pill that sits above it |
| Tiny labels and dense cards | Stitch Sales, Inventory (about 30% zoom) | Minimum 13 pt labels; one clear value per row |
| Colour-only status | Stitch "Healthy", "Pending", "Overdue" chips | Every status is text plus icon, never colour alone |
| Demo tags repeated on every card | Stitch | One "Sample data" note per screen |
| Generic icons | both | One line-icon set, each icon names its action |
| Violet accent beside blue | Lovable More → Appearance | One accent. Comparison only in the prototype. |

## 2. Ingredients (use where relevant, not everywhere)

| Ingredient | Where it belongs | Where it does **not** belong |
|---|---|---|
| **Floating tab pill** with filled active pill and haptic on change | Every top-level screen | Modal sheets, login |
| **Contextual action pill** above the tab pill (Search, Export, Share) | Report screen only | Home, lists |
| **Hero figure with "as of" time** and a delta chip (delta only after Mama defines it) | Home, report summary | Lists of rows |
| **Bottom sheet with grabber** (iOS) / scrim and back gesture (Android) | Filters, context switch, share, capture options | Confirmations that need full attention |
| **Confirm-before-send** review step | Share, capture save, approvals | Reading screens |
| **Capture review** with per-field confidence (text, not colour), Edit, and Confirm; nothing saves before Confirm | AI Capture | Ask and Explain answers |
| **Saved-copy strip** ("Saved 10:42. You are offline.") | Any screen showing cached data | Live screens |
| **Shape-matched skeleton** shown 300 ms or longer | All lists and hero cards | Buttons |
| **Pull to refresh** with last-updated time | Lists and reports | Forms |
| **Empty state with one next action** | Lists with no rows | Errors (those use the error pattern) |
| **Error with a support code and Retry** | Any failed request | Validation messages (inline under the field) |
| **Haptic on confirm only** | Approve, Confirm, Send | Scrolling, tab change (tab change: light tick, optional) |
| **Motion**: 180 ms ease for screens, spring for sheets; off under reduced motion | Transitions | Looping animation, decorative shimmer |

## 3. Per-screen decisions

| Screen | Job in one line | Hero | Primary action | Secondary | Must show |
|---|---|---|---|---|---|
| Sign in | Get in quickly | Workspace code field | Sign in | Show/hide password | Access denied with support code |
| Choose context | Pick company, branch, year | The current selection | Continue | Change later | Year defaults to current |
| **Home** | Know today's position | Receivables outstanding, "as of" time | Open Reports | Ask, Capture (one row) | Saved-copy strip when offline |
| Reports list | Find a report fast | Search field | Open a report | Favourites row | Empty and error states |
| **Report** | Read and act on one report | Summary figure with "as of" | Search (pill) | Filters sheet, Export, Share | Stale and offline states; grid only in landscape |
| Share sheet | Send safely | What will be sent | Review and send | Cancel | Approval required; nothing sent before confirm |
| **AI Studio** | Ask, explain, capture | Question field | Send | Ask, Explain, Capture tabs | Credit balance chip; "Draft, review before saving" on capture |
| Capture review | Check before saving | Extracted fields | Confirm | Edit each field | Confidence text per field; no auto-save |
| More / Profile | Settings and devices | Name and context | Switch context | Devices, share settings, sign out | Device sign-out confirm |

Bold rows are the first to build in the UI/UX workstream.

## 4. Accessibility and platform rules (non-negotiable)

- Works at 320 dp width and 200% text. Nothing clips; lists grow.
- Touch targets 44 pt (iOS) and 48 dp (Android). Contrast WCAG 2.2 AA.
- iOS: sheet grabber, swipe back, safe-area bottom for the pill. Android: back gesture closes sheets, predictive back, edge-to-edge.
- Dark mode is an option; light warm-ivory is the default.

## 5. What is deliberately NOT decided here

- Real numbers, comparisons and delta wording: need Mama's definitions.
- Final colour values beyond the accent: confirmed in the prototype with Mama.
- Motion timings: tuned on a device.

## 6. Start conditions for the UI/UX workstream

1. The screens it changes have passing tests and real backend data (not mock).
2. NFR checks for that screen have evidence (speed, accessibility, offline).
3. Mama has reviewed the prototype and approved the accent.
