# Design system (shared tokens and component rules)

Status: **candidate structure, not approved.** Final palette, logo and typography need Mama's sign-off (open decision O06). Do not present candidate values as final.

## Mobile sign-in direction (planned, AUTH)

Sathvik approved the original sign-in direction and System, Light and Dark modes on 17 Dec 2026. M1/T03 provides the shell and reusable tokens. Defer the screen to M2/T04 after the shell and mock auth contract are available. T05 owns workspace selection. O06 and the tenant identification question D12 remain open.

Use the **center sign-in screen** of Sathvik's Dribbble reference (reviewed 17 Dec 2026) for visual direction. Leave out the automotive artwork, onboarding carousel, account creation and alternate sign-in section. Show a back button only when there is a previous destination.

- Place **I solutions.Aiii** above a bold, left-aligned “Welcome back” and one short line such as “Sign in with your ERP credentials.” Use a single width-limited column with generous space before the form. Let that space shrink first when the keyboard opens.
- Keep **Username** and **Password** labels visible above pill-shaped fields. Use fine outlines, subtle shadows, leading user and lock icons, and a trailing Show password / Hide password control. Give focus and errors a clear outline and text cue.
- Make **Sign in** a full-width, high-contrast pill aligned with the fields. Start with a near-black button on a soft neutral surface in Light mode. Use a light button on a dark surface in Dark mode. System follows the device. Keep the layout stable across modes using shared color, type, spacing, radius and focus tokens.
- Submit only on explicit action. No username suggestions, signup, social login or standalone password reset. Keep password changes in ERP. Never log or persist the password.
- Start empty. Announce missing fields and focus the first error. Show progress and disable duplicate submissions. Explain offline or unavailable service and allow manual retry when available. Map [auth codes](AUTH-ARCHITECTURE.md#8-api-error-contract-all-services) to friendly messages, keep invalid credentials generic, respect `Retry-After` and clear protected state on revocation.
- Verify on physical Android and iOS devices with a small screen, large text, keyboard open, safe areas, screen readers and reduced motion. Keep the action reachable by scrolling. Check all themes for AA contrast and 44 pt / 48 dp minimum targets (N02, N08, N12).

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
