# Mobile-first UI design
Reuse approved Mama visual references in reference/notion-page-blueprint.md and reference/notion-handoff.md; mock data illustrative. Do not impose new palette as final. Candidate muted navy/teal, clean white/neutral surface, clear success/error, accessible contrast and readable numbers; request Mama approval of actual light/dark palettes, logo/typography before final UI styling.
## Visual direction (DECISIONS #47)
Mama's reference design is the agreed inspiration: light/neutral surface, large rounded inputs with leading icons, one dark primary button, show/hide password toggle, clear hierarchy (large heading, short subtitle, one primary action). Tailor it to the ERP and apply it consistently on every page. All colours, radii, spacing and type sizes belong in **one design-tokens file** (`packages/design-tokens`, T03); screens never hard-code them, so a palette change is one edit. Do not copy the reference's illustrations, car imagery, "Auto market" branding or its errors (duplicated "Forgot Password?", the "Sing in" typo).

**Login screen, proposed tailoring (pending Mama's confirmation; not decisions):** username and password (ERP verifier, ADR-37), not email; no "Create Account" screen (users come from the ERP directory); no Google or Apple sign-in (not in the approved auth design); no "remember me" (mandatory 15-minute inactivity logout); password reset route to be confirmed with Mama. Release builds must never accept the T03 mock sign-in (it works only when `__DEV__` is true); T04 wires the real login.

## Navigation and screens
1. Login: username/password, secure generic errors.
2. Company selection: dependent Company > Branch > Outlet, FY by company, auto-select unique options, No Company Access + Logout.
3. Shell: Home (authorized KPIs/staleness and quick actions), Reports (dynamic groups live name search; favourites expanded/recents collapsed, groups collapsed initially; multiple expansions), AI Studio (three experiences), More (settings/admin/usage/help). Proposed 4-tab mobile shell, desktop tree default visible, hide/show and width user saved; retain approved desktop/web structure adapted to mobile.
4. Reports: tabs/workspaces per context; preserve opened tabs on admin navigation; context switch accessible header; newly opened report manual Search required.
5. Filters above Search above grid; loader, empty, failure, stale and permission state as DOMAIN-REPORTING; auto-scroll after success; no heavy automatic fetch.
6. Report results: summary cards, horizontal scrollable grid/virtual rows, bottom or configured summaries, drill sheet with quality/design/colour/piece combinations; advanced settings via bottom sheet/menus; accessible touch targets. Table/columns temporary until real desktop/web table layout supplied; manifest-driven rendering preserves semantics and responsive adaptation.
7. Exports, share and print: explicit options and preview, background progress, authorization check, error/retry.
8. Admin monitoring and communication settings/audit (permission gated); dashboard preserves workspace. No credential display.
9. AI: voice/text command and presets; evidence-backed result cards; Smart Entry capture photo/voice/manual, extraction, editable preview, validation, approve and save, Excel status, AI wallet/trial and upgrade. Same operations manual where supported; credits shown clearly, no misleading gating.
10. Settings and logout; all cached sensitive data cleared on revocation/current logout; independent devices.
Design system: reusable tokens, components, accessible labels, locale/date/number and Indian business terminology; support Hindi, Telugu, English inputs; prioritize responsive low-end devices and unreliable networks. No fake enabled buttons in shipped screens. Review screenshot states per feature with Mama.


## Mobile readiness UI states
App resume/lock, poor network/stale source, no access, revoked content, privacy/AI consent, mic/camera denied/manual fallback, file upload/processing/approval and credit limits, help/support and data rights request, release compatibility and error/rollback notice. Physical-device and screen-reader, large text, contrast and touch targets in NFR N02/N04/N06/N12/N19; see MOBILE-ENGINEERING. Domain links primary isolutionsaiii.com (planned paths, not live).


## Frontend engineering rules (M0, ADR-21)
Use [DESIGN-SYSTEM.md](DESIGN-SYSTEM.md) for tokens and component conventions and [ENGINEERING-WORKFLOWS.md](ENGINEERING-WORKFLOWS.md#16-premium-frontend) for the screen workflow. Mobile is not a compressed desktop grid: summary first, progressive disclosure, virtualized rows, bottom sheets for advanced settings. No frontend screens are implemented until M1 (T03) is authorized.
