# Design system (shared tokens and component rules)

Status: **candidate structure, not approved.** Final palette, logo and typography need Mama's sign-off (open decision O06). Do not present candidate values as final.

## Login screen spec (DECISIONS #47, #53, #54, #55)

Status: **candidate. Palette, logo and typography still need Mama's sign-off (O06).** Reference: Sathvik's Dribbble "Auto market" set, centre phone (the second image he supplied; the other set is a backup). It is used for **structure and feel only**. Do not copy its illustrations, car imagery, name or its errors (duplicated "Forgot Password?", "Sing in"). The product name on screen is **I solutions.Aiii**.

Goal: a client should feel the quality in the first three seconds. We get that from craft (spacing, type, alignment, calm motion, instant feedback), not from heavy effects. The screen must stay fast on a mid-range Android phone.

### Layout (top to bottom, one column, 24 dp side padding, max width 480 dp, centred)
1. Safe area. Optional back button (44 x 44 dp circle, hairline border) only when there is a previous destination.
2. **Logo slot** (see below), then the wordmark **I solutions.Aiii**.
3. Heading **Welcome back** (display weight), one subtitle line: "Sign in with your ERP credentials."
4. **Username** and **Password** labels above pill fields with a leading icon. Password has a trailing Show / Hide control.
5. Form banner (only when there is something to say), then the full-width **Sign in** pill.
6. Optional divider "or" and **Continue with Google** (hidden behind a flag until T04G ships; Google's official G mark and brand rules apply). Microsoft only if later approved.
7. Footer help line: "Need help signing in? Contact your company administrator." (**pending Mama's confirmation** of the password-reset route; password reset stays in the ERP).

Left out on purpose: onboarding hero, create account (users come from the ERP directory), remember me (15-minute idle logout), Apple sign-in (not approved), a Forgot password link (the reset route is not confirmed), email field (we use username).

### Logo slot (no logo exists yet)
Fixed box above the wordmark, **56 dp high, up to 200 dp wide**, left-aligned, 24 dp below it. The asset is `contain`-fitted so nothing shifts when it loads. Light and dark variants are chosen by the theme. Source is an SVG (react-native-svg) or PNG at 1x to 3x, under 50 KB. Until the real logo exists, show a plain outlined rounded rectangle with **no glyph and no invented brand mark**, hidden from screen readers (the wordmark is read instead). When the real asset is set, its accessibility label is "I solutions.Aiii logo". Below 560 dp of free height (small phone or keyboard open) the slot collapses to zero height.

### Component sizes (targets; use design tokens, add a token if one is missing)
| Part | Size |
|---|---|
| Leading field icons | 20 dp, 1.5 stroke (lucide), muted colour |
| Back arrow icon | 24 dp inside a 44 dp target |
| Show / Hide icon | 20 dp inside a 44 dp target (48 dp on Android) |
| Field and button height | 56 dp, full pill radius |
| Label | 14 / 20, semibold, 8 dp above the field |
| Gap between fields | 16 dp; 24 dp before the primary button |
| Primary button | near-black on light, light on dark (palette candidate) |
| Minimum touch target | 44 pt iOS / 48 dp Android |

### Error placement
- **Field error:** in a helper line of fixed 20 dp height reserved under every field, so an error appears without moving anything (zero layout shift); 8 dp gap above it, icon + text in the danger colour (never colour alone), 1.5 dp danger outline. Announced as a live region; focus moves to the first invalid field.
- **Form error (server or network):** a banner **directly above the Sign in button**, so it sits beside the action that failed and stays in view with the keyboard open. It shows the message and the small "Support code".
- Invalid credentials: always the same generic message. Keep the username, clear the password, focus the password field.
- Rate limited (429): message with a live "Try again in n seconds" from `Retry-After`; button disabled until then.

### State screens
| State | What the user sees |
|---|---|
| Empty (first open) | Both fields empty, no errors, button enabled (empty submit gives field errors, not a request) |
| Restoring session | Form-shaped skeleton (no spinner) while secure storage is read; feedback within 300 ms (N04) |
| Loading (submitting) | Button shows inline progress and "Signing in...", fields read-only, duplicate taps ignored |
| Field error | Missing field(s): per-field message, first one focused |
| Invalid credentials | Generic banner above the button, password cleared |
| Rate limited | Banner with countdown (see above) |
| Service unavailable or offline | "Can't reach the service. Check your connection and try again." with a Retry button; fields keep their values |
| Session ended | Banner "Your session ended. Sign in again." |
| Keyboard open | The space above the heading shrinks first, the logo slot collapses, the screen scrolls so the button stays reachable. No jump on open or close. Android uses resize. `keyboardShouldPersistTaps="handled"` |
| Small phone and large text | Works at 320 x 568 dp and at 200% system font size: text wraps, controls grow, nothing is clipped, the screen scrolls |
| Theme | System by default. Light and Dark share one layout. A System / Light / Dark chooser appears on the login screen in dev and preview builds only; in release it lives in Settings (DECISIONS #56). Each theme passes AA contrast |
| Reduced motion | All movement off; only a short opacity change (120 ms or less) remains |

### Motion and performance (hard rules)
- Use **react-native-reanimated** (already pinned, runs on the UI thread). Animate only `transform` and `opacity`. No JS-driven animation loops, no per-frame state updates. "Framer Motion" is a web library and does not run in React Native; Reanimated is the equivalent.
- Five purposeful motions only: (1) entrance, fields fade and rise 8 dp, 200 ms, 40 ms stagger, once; (2) press, scale 0.98 in 120 ms; (3) focus, border colour in 120 ms; (4) invalid credentials, a 2-cycle 4 dp shake in 240 ms (reduced motion: none); (5) screen transition by the router, 200 ms.
- No blur, no gradient and no noise texture on the login screen (costly on Android). Flat surfaces with hairline borders.
- The login screen is short, so no scroll-linked effects here. Smooth scrolling is a rule for the report grids later (virtualized lists, no heavy work in render).
- **Budget (proposed; NOT RUN until measured):** no more than 2 consecutive dropped frames during entrance, keyboard open and the shake, on a real mid-range Android phone (Vivo V60E) in a **release build**, plus a tap-to-feedback response of 100 ms or less. The builder records the real numbers and the NFR-SLO IDs it maps to. We never claim "no hanging" without those numbers.
- Libraries: Reanimated, SVG, Lucide and safe-area are installed and pinned. `expo-haptics` ~58.0.8 (a light tick on the primary press and on errors) is approved and pinned (DECISIONS #56). `expo-blur` and `expo-linear-gradient` are not used on this screen. React Bits, Aceternity UI and Watermelon UI are web (React DOM) libraries and cannot run in this app; use them as visual inspiration only, copy no code.

### Accessibility
Reading order: wordmark, heading, subtitle, Username, Password, Show/Hide, Sign in. Every control has a label and role; errors are live regions; password never read back; focus visible with an outline and not colour alone; text and controls meet WCAG 2.2 AA; large text and reduced motion respected.

### Copy (English; Hindi and Telugu later)
Heading "Welcome back". Subtitle "Sign in with your ERP credentials." Labels "Username", "Password". Button "Sign in". Invalid credentials "Username or password is incorrect." Rate limit "Too many attempts. Try again in {n} seconds." Service "Can't reach the service. Check your connection and try again." Session ended "Your session ended. Sign in again." Map every [auth code](AUTH-ARCHITECTURE.md#8-api-error-contract-all-services) to one of these.

### Palette note
The colours stay the candidate set in `packages/design-tokens` (#47) until Mama approves. Alternatives such as warm alabaster with a bronze accent, or a dark obsidian with a champagne accent, may be shown to Mama as options at O06. Never raw `#000000` or `#FFFFFF` backgrounds; every colour, radius and spacing value comes from the tokens file.

### Verification (details in briefs/GOOGLE-AUTH-AND-LOGIN-POLISH.md, P1 to P8)
Jest/RNTL tests for every state above; a token contrast test; a check that no screen file contains a hard-coded colour or pixel value (with a visible failing control); a reduced-motion test; a keyboard and large-text check; screenshots in light and dark on the Vivo V60E in a release build. Anything not run is NOT RUN.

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
