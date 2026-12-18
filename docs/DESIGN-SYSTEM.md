# Design system (shared tokens and component rules)

Status: **candidate structure, not approved.** Final palette, logo and typography need Mama's sign-off (open decision O06). Do not present candidate values as final.

## Login screen spec (DECISIONS #47, #53, #54, #55)

Status: **build-ready for the login screen. The palette below is Sathvik's O06 choice (18 Dec 2026); Mama's confirmation of palette, logo and typography is still open and a change stays a one-file token edit.** Reference: Sathvik's Dribbble "Auto market" set, centre phone (the second image he supplied; the other set is a backup). It is used for **structure and feel only**. Do not copy its illustrations, car imagery, name or its errors (duplicated "Forgot Password?", "Sing in"). The product name on screen is **iSolutions.aiii**.

Goal: a client should feel the quality in the first three seconds. We get that from craft (spacing, type, alignment, calm motion, instant feedback), not from heavy effects. The screen must stay fast on a mid-range Android phone.

### Layout (top to bottom, one column, 24 dp side padding, max width 480 dp, centred)
1. Safe area. Optional back button (44 x 44 dp circle, hairline border) only when there is a previous destination.
2. **Logo slot** (see below), then the wordmark **iSolutions.aiii**.
3. Heading **Welcome back** (display weight), one subtitle line: "Sign in with your ERP credentials."
4. **Username** and **Password** labels above pill fields with a leading icon. Password has a trailing Show / Hide control.
5. Form banner (only when there is something to say), then the full-width **Sign in** pill.
6. Optional divider "or" and **Continue with Google** (hidden behind a flag until T04G ships; Google's official G mark and brand rules apply). Microsoft only if later approved.
7. Footer help line: "Need help signing in? Contact your company administrator." (**pending Mama's confirmation** of the password-reset route; password reset stays in the ERP).

Left out on purpose: onboarding hero, create account (users come from the ERP directory), remember me (15-minute idle logout), Apple sign-in (not approved), a Forgot password link (the reset route is not confirmed), email field (we use username).

### Logo slot (no logo exists yet)
Fixed box above the wordmark, **56 dp high, up to 200 dp wide**, left-aligned, 24 dp below it. The asset is `contain`-fitted so nothing shifts when it loads. Light and dark variants are chosen by the theme. Source is an SVG (react-native-svg) or PNG at 1x to 3x, under 50 KB. Until the real logo exists, show a plain outlined rounded rectangle with **no glyph and no invented brand mark**, hidden from screen readers (the wordmark is read instead). When the real asset is set, its accessibility label is "iSolutions.aiii logo". Below 560 dp of free height (small phone or keyboard open) the slot collapses to zero height.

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

### Field behaviour (high-value details, no decoration)
- **Focus:** the active field gets a 1.5 dp border in the accent colour and its 20 dp leading icon takes the accent tint. No glow, no blur.
- **Clear (x) button:** appears inside the Username field only while it has text; 44 x 44 dp target, label "Clear username", clears and keeps focus in the field.
- **Keyboard flow:** Username key is "Next" and moves focus to Password; Password key is "Go" and submits the form directly. No suggestions or autofill of other accounts.
- **Validation on blur, never while typing:** a touched field that is empty after trimming shows "Username is required." or "Password is required." in its reserved 20 dp helper line when it loses focus. Typing clears the message. The Username check is "required", not "email format": ERP usernames are not email addresses (T04 pre-set answer). Email-format checks belong to the Google flow, where the provider supplies the email.
- **Sign in button:** on press it keeps its exact 56 dp height and width, switches to a disabled "Signing in..." state with an inline progress mark, and ignores further taps until the request ends. It returns to "Sign in" on failure.
- **Haptics (`expo-haptics`, light tick only):** on the Sign in press, on the Show / Hide password toggle, and when the error banner appears. A haptics failure never blocks the flow. Off when the OS has haptics disabled.

### Error placement
- **Field error:** in a helper line of fixed 20 dp height reserved under every field, so an error appears without moving anything (zero layout shift); 8 dp gap above it, icon + text in the danger colour (never colour alone), 1.5 dp danger outline. Announced as a live region; focus moves to the first invalid field.
- **Form error (server or network):** a banner **directly above the Sign in button**, so it sits beside the action that failed and stays in view with the keyboard open. It shows the message and the small "Support code".
- Invalid credentials: always the same generic message. Keep the username, clear the password, focus the password field.
- Rate limited (429): message with a live "Try again in n seconds" from `Retry-After`; button disabled until then.

### State screens
| State | What the user sees |
|---|---|
| Empty (first open) | Both fields empty, no errors, button enabled (empty submit gives field errors, not a request) |
| Restoring session | Plain canvas for the first 200 ms (a fast check never flashes a skeleton), then a form-shaped skeleton with no spinner until secure storage answers (feedback within 300 ms, N04) |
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

### Palette (Sathvik, O06, 18 Dec 2026: modern architectural minimal, no gold)
| Token | Light (default; "dark toggle off") | Dark |
|---|---|---|
| `bg` canvas | `#F8F9FA` | `#0B0F17` |
| `surface` fields and cards | `#FFFFFF` | `#131926` |
| `border` hairline, 1 dp | `#E2E8F0` | `rgba(255,255,255,0.08)` |
| `text` | `#0F172A` | `#F8FAFC` |
| `textMuted` | `#475569` | `#94A3B8` |
| `primary` Sign in fill | `#0F172A` (label `#FFFFFF`) | `#F8FAFC` (label `#0B0F17`) |
| `accent` | `#2563EB` | `#38BDF8` |

`accent` is used only for the focus border and ring, the active leading icon, and links. Success, warning and danger keep the existing token values and must pass 4.5:1 on the new surfaces (checked by the token tests). Every colour, radius and spacing value comes from `packages/design-tokens`; never raw values in screens.

Measured contrast (computed, WCAG relative luminance): text on canvas 16.9:1 light and 18.3:1 dark; muted text 7.2:1 and 7.5:1; accent on white 5.2:1, on dark surface 8.2:1; Sign in label 17.9:1 and 18.3:1. **One finding:** the field hairline `#E2E8F0` on `#FFFFFF` is only 1.2:1 (dark about 1.3:1). WCAG 1.4.11 asks 3:1 for the boundary of a form field unless the field is identifiable another way. Decision for Sathvik: (a) keep the soft hairline and rely on the always-visible label, the fill and the accent focus state, or (b) darken the unfocused border to about `#8593A8` in light (3:1 on white) and about `#5B6577` in dark. Until decided, the token test for this is a visible TODO, not a pass.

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

## Production-level UI/UX and performance standards (all screens)

Global baseline for every screen after login (Sathvik, 18 Dec 2026). Each item needs real-device evidence before it is called done (docs/MOBILE-ENGINEERING.md, NFR-SLO); nothing here is a claim that a screen already meets it.

### 1. Loading and perceived speed
- No centred spinner for first loads. Show layout-matched skeletons (`#E2E8F0` light, `#1E293B` dark) with the exact height, radius and position of the incoming content, so nothing shifts when data arrives.
- 200 ms rule: show a skeleton or progress only if the request takes longer than 200 ms. Instant or cached results render directly.
- Load above-the-fold content first; lazy-load off-screen tabs, heavy charts and below-the-fold sections so first mount stays under 300 ms.

### 2. Lists and pagination
- Dynamic lists use `@shopify/flash-list` with estimated item sizes, never `.map()` inside a `ScrollView`.
- Infinite scroll prefetches at 30% from the bottom (`onEndReachedThreshold={{0.3}}`) with a small inline footer loader, never a blocking modal.
- Pull to refresh on every data screen (`RefreshControl`) with `Haptics.selectionAsync()` when the threshold triggers.

### 3. Instant feedback
- Every mutating button locks on the first tap and shows inline progress until the request ends.
- Optimistic updates only for app-owned, reversible, non-financial actions (preferences, favourites, saved views); on failure roll back and show a retry toast.

### 4. Offline, caching and recovery
- Show last-known data instantly while fresh data loads in the background (TanStack Query cache), with a slim top pill "Offline - showing saved data" when the network drops. Never a blocking modal.
- Every failed fetch renders an inline error card with a plain reason and one "Try again" button (48 dp).

### 5. Navigation and gestures
- Restore scroll position when returning from a detail screen. Tapping the active tab scrolls to the top.
- Android back closes sheets, modals and search first, then navigates, then exits.
- Confirm "Discard unsaved changes?" before losing an edited form.

### 6. Images and media
- `expo-image` with caching, explicit dimensions and a neutral placeholder; thumbnails in lists, full resolution only in detail.

### 7. Security and session
- On a 401 keep the user's route, show the login screen with "Session ended - sign in again", and return them after re-authentication. The preserved route never contains tokens or business data.
- When the app goes to the background, mask sensitive ERP figures with a solid cover (no blur library).

### 8. Legacy Android hardware and unreliable networks (3 to 4 GB RAM phones, 3G/4G)
- **Memory:** no full-resolution images in memory; explicit pixel sizes and thumbnails (about 200 x 200 for avatars and list images) through `expo-image`. `FlashList` with a conservative `drawDistance` (250), recycled rows, no heavy nested state in rows. Every `useEffect` subscription, socket, timer and animation loop returns a cleanup so an 8-hour shift does not leak.
- **Rendering:** no real-time blur, no multi-stop gradients, no heavy shadows (elevation above 3) and no complex SVG filters on lists or animated views. Animate only `transform` and `opacity` with Reanimated on the UI thread; never `width`, `height`, `padding`, `margin`, `top` or `left`. Hermes on; R8 shrinking for Android release builds; cold start target about 1.5 s on an older phone (proposed, measured on a release build before it is claimed).
- **Network:** retry idempotent GETs up to 3 times with exponential backoff and jitter (1 s, 2 s, 4 s) and show "Slow connection - still trying..." after 4 s. Cancel in-flight calls with `AbortController` on a new search (300 ms debounce) or when leaving the screen. Compressed JSON and 20 to 25 items per page.
- **Offline queue:** payloads of permitted offline actions are stored locally in order with a "Pending sync" badge and replayed first-in first-out when the network returns.
- **Device chaos:** persist form drafts and navigation state so returning after the OS killed the app restores the screen and unsaved input. Test every screen at 130% font scale and at 320 to 360 dp widths; long labels use `numberOfLines` with tail ellipsis. Never use the device clock for business logic or token validation; use server UTC. Wrap major screen modules in error boundaries that show a "Reload section" card instead of crashing the app.

### 9. iOS and cross-platform parity
- **Navigation and safe areas:** keep the native swipe-back gesture on stack screens and never block the left edge with a full-width carousel. Use safe-area insets on every screen so headers clear the Dynamic Island and the primary button sits at least 16 dp above the home indicator. Scroll views use `keyboardDismissMode="interactive"` on iOS.
- **Feel:** `Haptics.impactAsync(Light)` for primary taps and `Haptics.notificationAsync(Success)` for completed actions. Springs (damping 20, stiffness 280) must stay smooth at 120 Hz and frame-locked at 60 Hz. Keep iOS rubber-band overscroll and Android's native overscroll.
- **Type, depth, inputs:** font weights 500 and 600 must look the same on iOS and Android (side-by-side check). Depth comes from the 1 dp hairline plus tonal surface contrast, not shadows, so cards look identical on both platforms. Autofill uses `textContentType` and `autoComplete` that match the field.
- **Lifecycle:** mask sensitive screens in the app switcher when `AppState` is `inactive` or `background` (solid cover). Never show a raw system permission dialog (camera, notifications, location) at cold start; show an explanation sheet first. Every tap gives immediate feedback (0.97 scale or opacity) and no 300 ms delay.

### Project rules that win over the baseline (adjustments)
- **No optimistic UI for money, stock, approvals or quantities.** ERP writes are disabled in V1 and approvals need explicit confirmation; those wait for the server.
- **Cached data is a snapshot, not truth.** Cached business data is encrypted on device, cleared on logout, revocation and permission removal (docs/UX-DESIGN.md item 10), and the offline pill and screens show "as of" time so stale figures are never mistaken for live ones.
- **Dependencies need a VERSION-PINS entry and Sathvik's approval before first use:** `expo-image`, `@react-native-community/netinfo`, a cache store. MMKV needs native code and does not run in Expo Go (it would need a development build); prefer the pinned `expo-sqlite` or TanStack Query persistence. `expo-blur` and `expo-linear-gradient` stay out (DECISIONS #56).
- Reduced motion, 44 pt / 48 dp targets, AA contrast and the tabular numerals rule apply everywhere.
- **Offline queue scope (section 8).** V1 has ERP writes disabled and business writes need server validation. Only app-owned draft or staged operations may be queued. Each queued item carries an idempotency key, the tenant and context it was created in, and is re-authorised by the server on replay; items are dropped on logout, revocation or permission removal, and conflicts are shown to the user, never silently overwritten. Login, token refresh and approvals are never queued.
- **Storage (section 8).** MMKV is not available in Expo Go; use the pinned `expo-sqlite` for drafts and the queue.
- **Fonts (section 9).** `Inter` and `Playfair Display` are not adopted: Playfair is Latin-only and the product needs Hindi and Telugu glyphs. Typography stays the token candidate until Mama approves it; any chosen font must cover Hindi and Telugu.
- **Autofill (section 9).** The sign-in field is a username, so it uses `textContentType="username"` and `autoComplete="username"`, not `emailAddress`.
- **Clock (section 8).** The client schedules token refresh from server-supplied lifetimes (`expires_in`), not from comparing device time to a token timestamp; the server remains the only judge of expiry.
- **R8 and build flags (section 8).** R8 shrinking and similar Android build settings need a config plugin and a release build, not Expo Go; add the plugin to VERSION-PINS with approval when the release pipeline is built.
- **Haptics (section 9).** `Haptics.notificationAsync(Success)` is the same approved `expo-haptics` package (DECISIONS #56) and may be used on later screens for completed actions.

## Platform adapter specification (the 20% OS divergence layer)

The 80% shared core is the token file (`packages/design-tokens`), the components and the screen specs above. This section is only what must differ per OS. It lives in one module, `apps/mobile/src/theme/platform.ts` (`getPlatformAdapter()` / `adapterFor(os)`), so primitives import constants instead of branching on `Platform.OS`. Any OS that is not iOS (Android, web, unknown) gets the conservative Android budgets. Numbers marked "proposed" are starting budgets and become targets only after release-build measurements on real devices.

| Concern | iOS | Android (legacy and low-RAM) |
|---|---|---|
| Supported OS | iOS 16.4+ | **Android 7+** (Expo SDK 58 floor; Android 6.0 cannot be supported) |
| `minTouchTarget` | 44 pt | 48 dp |
| `maxFontMultiplier` (tight controls only: icon buttons, tab labels, badges) | 1.3 | 1.3 |
| `keyboardDismissMode` | `interactive` | `on-drag` |
| Keyboard resize | system | `android.softwareKeyboardLayoutMode: "resize"` in `app.json` (a build setting, not a prop) |
| `listDrawDistance` (FlashList) | 500 (proposed) | **250**, stateless row cells |
| `imageDecodeCap` (expo-image list thumbnails) | 400 x 400 (proposed) | **200 x 200**, plus a memory-cache cap |
| `allowBackdropBlur` | capability true, but `expo-blur` is NOT approved (DECISIONS #56) | **false** |
| Gradients, SVG filters | none (see shared rules) | forbidden; `maxElevation` 3 on animated or scrolling surfaces |
| Motion | Reanimated `transform` and `opacity` only; spring damping 20, stiffness 280 | same, UI thread; spring same until measured on a low-end phone |
| `hapticMap` | `primaryTap` and `toggle` impact light; `selectionTick` selection; `success` and `error` notification | same descriptors, honouring the OS haptics setting |
| Back navigation | native left-edge swipe-back kept (`gestureEnabled: true`); carousels must not take the left edge | no edge gesture; hardware and gesture back is intercepted so sheets, modals and search close first |
| Bottom clearance | safe-area insets plus 16 dp above the home indicator | safe-area insets only |
| Credentials autofill | `textContentType`: `username`, `emailAddress`, `password`, `oneTimeCode`; `autoComplete` to match | `autoComplete` only |
| App switcher privacy | solid mask on `inactive` and `background` | solid mask on `background` |
| Process death | persist drafts, offline queue and navigation state | same, and more important: OEM managers (Xiaomi, Vivo, Samsung, Oppo) kill background apps early |
| Cold start | n/a | Hermes (default) plus R8 shrinking for release builds; target about 1.5 s on slow storage (proposed, measured before claimed) |
| Permissions | custom explanation sheet before every system prompt (iOS asks once) | same |

### Corrections to the requested wording (so nobody builds the wrong thing)
- **Android 6.0 is not supported.** Expo SDK 58 requires Android 7+ (docs/VERSION-PINS.md). The legacy budgets are for old and low-RAM Android 7+ phones.
- **`useNativeDriver` does not apply.** That is the old React Native `Animated` API. Reanimated animations run on the UI thread by default; use only `transform` and `opacity`.
- **MMKV is not used.** It needs native code and does not run in Expo Go. Drafts, the offline queue and navigation state use the pinned `expo-sqlite`.
- **Font cap scope.** A 1.3 multiplier on controls never replaces accessibility scaling of body text, labels and inputs, which must keep scaling (the login screen is checked at 200%).
- **`emailAddress` autofill** applies only to real email fields (for example the Google flow). The sign-in field is a username and uses `username`.
- **Blur.** "Blur or mask sensitive screens" is implemented as a solid cover on both platforms. `allowBackdropBlur` is a capability flag, not permission: no screen imports `expo-blur` until Sathvik approves it.
- **Offline queue scope** is limited by the adjustments in "Project rules that win over the baseline".

### Tests that hold this section in place
`apps/mobile/__tests__/platform.test.ts` asserts the exact Android budgets and iOS capabilities, that an unknown OS falls back to Android, that the iOS values would fail the Android budget check (a visible negative control), and that `app.json` sets the keyboard resize mode and the app name `iSolutions.aiii`.

