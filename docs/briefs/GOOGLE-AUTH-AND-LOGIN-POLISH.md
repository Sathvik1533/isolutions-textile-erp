# Brief: Google sign-in (Microsoft under consideration) and login visual polish

Status: **DRAFT until Sathvik writes "approved: GOOGLE-AUTH" and "approved: LOGIN-POLISH"** (two separate approvals, because one is a security boundary and the other is visual). Proposed task IDs: `T04G` (Google sign-in) and `T03P` (login polish). A new task row in docs/TASKS.md needs Sathvik's approval. Reviewer: Claude. Decisions: DECISIONS #53 (sign-in), #54 (polish), #47 (visual direction), #15 (domain and wordmark).

Written for: Sathvik (approval and product decisions) and the Antigravity builder after approval.

**Order (Sathvik, 18 Dec 2026): login polish (`T03P`) goes first, now, and does not wait for Google.** It needs the reference image and an updated docs/DESIGN-SYSTEM.md login spec first (that file still says "no social login" and "defer the screen", both out of date after #53 and #54). Google sign-in (`T04G`) follows after its open questions are answered and T04 is merged.

## 1. Why
Existing clients already connect with Google, so Google sign-in is a near-term requirement (#53). The login screen also needs a visual pass: the reference layout from #47, and a dedicated logo slot above the product wordmark (#54). Both are near-term, not future milestones.

## 2. Sign-in: what changes and what does not
**Changes:** the login screen offers "Continue with Google" next to username and password. Microsoft sign-in is a candidate only (open question Q3).
**Does not change (ADR-37):**
- The FastAPI auth service is the only token issuer. Google never gives the app a token that Django accepts.
- Django verifies only our own access tokens, and still checks live session, credential epoch and tenant membership on every request.
- The ERP directory is the only source of users. There is no self-service sign-up, and a Google account does not create a user.
- Password login stays. Sessions use the same rules as today: 15 minute idle, 12 hour absolute, refresh with zero grace, rotation and reuse detection.

## 3. Recommended design (not decided; open questions in section 8)
1. **Flow:** authorization code with PKCE, through the system browser (Expo AuthSession). The app is a public client: no Google client secret ever ships in the app.
2. **Server side (auth service):** exchange the code at Google's token endpoint. Validate the ID token: signature via Google's published keys, `iss` (`https://accounts.google.com` or `accounts.google.com`), `aud` equals our client ID, `exp`, `nonce` equals the value we sent, `email_verified` true. Use `state` against CSRF.
3. **Identity mapping, explicit link only:** the auth service maps the Google `sub` to an existing active ERP user through an `auth.external_identities` table (`provider`, `subject`, `user_id`, `linked_by`, `linked_at`, unique on `provider`+`subject`). A link is created by an administrator action, not by the user. Matching on email alone is rejected: it allows account takeover through a reassigned or spoofed address.
4. **After mapping:** call core `identity/state` (the existing internal endpoint) and apply the same checks as password login: active, not deleted, active membership, current credential epoch. Then issue our own tokens.
5. **Client:** store the session in expo-secure-store, as in T04. The Google token is used once and discarded.
6. **Microsoft (later, if approved):** same pattern with Microsoft Entra ID OIDC. A separate brief.

## 4. Scope
**In:** Google OIDC login in `services/auth` (route, validation, link table and migration in the `auth` schema, owned by the auth service per DECISIONS #44); core call reuse; the login screen button; administrator link action (define the surface with Sathvik, see Q1); configuration of client ID and redirect URI through Compose or environment secrets, never hard-coded (DECISIONS #42); tests in section 5.
**Out:** self-service account creation; Apple sign-in (excluded unless Sathvik decides otherwise, Q3); Microsoft implementation; any DNS change or new domain (DECISIONS #27); a Google Cloud project or OAuth client created by an agent (Sathvik does this, see Q4); any purchase.

## 5. Acceptance (Claude writes these tests first; every safety row needs a negative test and a control)
| # | Criterion | Negative test (must fail when broken) | Control |
|---|---|---|---|
| G1 | ID token validated | Wrong `iss`, wrong `aud`, expired `exp`, `nonce` mismatch, `alg=none`, unknown `kid`: accepted | Valid token: accepted |
| G2 | State and PKCE enforced | Missing or wrong `state`, missing `code_verifier`, replayed code: accepted | Correct flow: accepted once |
| G3 | Unlinked Google account | Google account without a link gets a session: fail | 401 `AUTH_INVALID_CREDENTIALS` (generic); after an explicit link: 200 |
| G4 | Email match alone | Same email as an ERP user but no link: accepted: fail | 401 (generic); link then 200 |
| G5 | Linked but deactivated or deleted user | Session issued: fail | 401, never 500 (regression of PR #3 behaviour) |
| G6 | Credential epoch | Old session still valid after an ERP credential change: fail | Old session ended; new login works |
| G7 | Google unavailable | Silent fallback to password path, or 500: fail | 503 `AUTH_UNAVAILABLE`, problem+json, with the request ID |
| G8 | No secret in the app | Google client secret in the bundle or in source: fail | Build check: no `client_secret` string in the mobile bundle |
| G9 | No token or code in logs or errors | Any Google token, code or password in a log line or error body: fail | Log scan test finds none |
| G10 | Redirect and scheme | Redirect URI not on the allow-list accepted: fail | Only the configured URI works |

**Real-world tests (template section 5):** email case variations (`User@Gmail.com`), trailing space and newline in the email, a display name with Gujarati or Devanagari characters, 20 concurrent sign-ins, a 30 second clock skew (tolerated, never extends expiry), the same code submitted twice, and Google down.

## 6. Polish: acceptance (T03P)
The full screen spec is in docs/DESIGN-SYSTEM.md, section "Login screen spec". The builder implements that spec and nothing beyond it. Build starts only after PR #17 (T04) is fixed and merged, because both change the same login screen files.
| # | Criterion | Test or check |
|---|---|---|
| P1 | Layout follows the reference structure in #47 (not a pixel copy) | Side-by-side review with Sathvik; screenshot evidence. NOT RUN until done |
| P2 | Logo slot above the wordmark | Renders a neutral placeholder when no asset is set; accessible label; size from a token |
| P3 | No hard-coded colours, radii or spacing in screens | Grep check fails if a hex colour or pixel value is added to a screen file (negative control: insert one and show it fail) |
| P4 | Contrast | Body text at least 4.5:1; large text at least 3:1 (automated check on the token palette) |
| P5 | Touch targets | At least 44 x 44 pt for inputs, the primary button and the show/hide password toggle |
| P6 | Accessibility | Labels for screen readers; focus order; show/hide password announced |
| P7 | Real device | Vivo V60E (Android) in Expo Go with the development LAN configuration (#36, #46). NOT RUN until the LAN configuration exists |
| P8 | Mama's approval | Palette, logo and wordmark approved by Mama before final styling (docs/UX-DESIGN.md). Until then the palette is marked not final |

Do not copy the reference's illustrations, car imagery, branding or its errors (duplicated "Forgot Password?", "Sing in").

## 7. Stop and report if
A change needs a security decision not written here; a Google or Microsoft account has to be created by the agent; a DNS record or domain is needed; a step needs real client data or a real logo before Mama approves it.

## 8. Open questions for Sathvik (blocking)
- **Q1. Linking.** Confirm that the link is created by an administrator (recommended), not by the user and not by automatic email matching. Which screen or command does the administrator use? Until a link exists, a Google user cannot sign in.
- **Q2. Google domain.** Accept any Google account, or only accounts on the company's Google Workspace domain (recommended, and state the domain)?
- **Q3. Microsoft and Apple.** Does the company use Microsoft 365 or Entra ID (then Microsoft is a real option, a separate brief)? Should Apple stay excluded?
- **Q4. Google Cloud client.** The OAuth client is created in Google Cloud by Sathvik, with his account. Confirm there is no spend, and that he is willing to set the consent screen name and redirect URI.
- **Q5. Stored data.** Store only the Google `sub` (recommended) or also the email? This is personal data: it needs a privacy review first (docs/PRIVACY-COMPLIANCE.md) and no transfer to an AI service.
- **Q6. Wordmark. RESOLVED:** **iSolutions.aiii** (Sathvik, 18 Dec 2026, latest). Rename the older "I solutions.Aiii" strings in the app (login and tab screens) in the polish task and update the existing tests.
- **Q7. Logo and palette.** Mama supplies the logo and approves the palette (#54, #47). Until then the placeholder stays.
- **Q9. Haptics. RESOLVED:** `expo-haptics` ~58.0.8 approved and pinned (DECISIONS #56).
- **Q10. Theme chooser. RESOLVED:** dev and preview only on the login screen; Settings in release (DECISIONS #56).
- **Q8. Dependency.** The physical-device check (P7) needs the development LAN configuration (#36, #46). Does Sathvik want that built as part of T03P or as a separate step?

## 9. Order of work (after approval)
1. Claude writes the G1–G10 tests on a branch from the latest main (they fail first).
2. Builder implements the auth route, link table and migration; tests go green; reviewer checks the auth boundary.
3. Builder implements the login button and polish (P1–P6); the grep and contrast checks go in CI.
4. Physical device (P7) and Mama's approval (P8) are recorded as NOT RUN until done.
