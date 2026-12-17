# Design system (shared tokens and component rules)

Status: **candidate structure, not approved.** Final palette, logo and typography need Mama's sign-off (open decision O06). Do not present candidate values as final.

## Token categories (platform-independent, stored once in `packages/contracts` or a `packages/design-tokens` package when scaffolded)
| Category | Tokens | Notes |
|---|---|---|
| Color (semantic) | `bg`, `surface`, `surface-raised`, `text`, `text-muted`, `border`, `primary`, `on-primary`, `success`, `warning`, `danger`, `info`, `focus` | Candidate direction: muted navy + teal on neutral surfaces (ADR-12). Light + dark. Contrast WCAG 2.2 AA. |
| Typography | `display`, `title`, `heading`, `body`, `body-strong`, `caption`, `numeric` | One heading + one body family, limited weights. Tabular figures for numbers/meters/amounts. Must support Hindi + Telugu glyphs. |
| Spacing | 4-pt scale: 4, 8, 12, 16, 24, 32, 48 | |
| Radius | `sm`, `md`, `lg`, `full` | One radius language across components |
| Elevation | `0`–`3` | Native shadows on mobile; borders preferred on dense data views |
| Motion | `fast` 120ms, `base` 200ms, `slow` 320ms; standard easing | Disabled/reduced when the OS reduce-motion setting is on. Never blocks a business action. |
| Touch | min target 44pt iOS / 48dp Android | |

## Component conventions
Button (primary/secondary/ghost/destructive; loading, disabled), TextField, Select/Picker, FilterRow (full width), SearchButton, SummaryCard, DataGrid (virtualized, sticky header, frozen columns), BottomSheet, Toast/Banner (success/error/offline/stale), EmptyState, ErrorState, Skeleton, PermissionRevokedState.

Implementation differs per platform (React Native components vs web shadcn/ui), tokens are shared.

## Interaction rules
- One clear primary action per screen (e.g. **Search** on report screens).
- Loading feedback within 300 ms (N04); prevent repeat taps while searching.
- Errors say what happened and what to do next, in the approved wording (DOMAIN-REPORTING.md).
- Numbers: exact decimals, Indian grouping (12,34,567.89), units always shown (m, kg, pcs).
- No fake enabled buttons, invented data, testimonials or metrics.
