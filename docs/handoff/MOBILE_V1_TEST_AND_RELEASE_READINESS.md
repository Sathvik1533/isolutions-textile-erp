# Mobile V1 Test and Release Readiness

- **Owner of this file:** Claude. **Head:** `agent/antigravity-implementation` @ `51910cd`.
- **Verdict:** **NOT release-ready.** Unit and component tests pass locally. No CI run, no native build and no device test has happened on this branch.
- **Rule:** a check is `PASS` only if it ran here, on the stated commit, with the stated tool versions. Everything else is `NOT RUN` or `BLOCKED`.

## 1. Toolchain used for evidence

| Tool | Version |
|---|---|
| Node | 24.22.3 (required: `>=24 <25`) |
| bun | 1.3.11 |
| Expo SDK | 58 |
| Test runner | jest-expo with React Native Testing Library |

## 2. Checks that ran (head `51910cd`; test rows re-run on the M4 credit balance commit)

| Check | Command | Result |
|---|---|---|
| Repository guard | `python3 scripts/check_repo.py .` | PASS (5/5) |
| Whitespace | `git diff --check` | PASS |
| Lint | `bun run lint` (ESLint + Prettier) | PASS |
| Type check | `bun run typecheck` | PASS (0 errors) |
| Unit and component tests, warm | `bun run test -- --ci` | PASS: 28/28 suites, 561/561 tests (22 Dec, after MOB-A2 and MOB-A1; 25/502 at `51910cd`) |
| Same, cold cache | `bun run test -- --ci --no-cache` | PASS: 28/28 suites, 561/561 tests |
| Dependency audit | `bun audit --audit-level=high` | PASS (exit 0) |
| Design tokens | `packages/design-tokens` tests | PASS (21 passed, 1 todo) |
| Mutation checks | Remove the offline fallback guard; allow fallback on any error; remove the search abort; remove both `BUG-T09-2` guards; drop the wallet consistency check; skip wallet parsing | Each one makes a test fail (tests are real) |

## 3. Checks not run

| Check | Status | Why / what unblocks it |
|---|---|---|
| CI (`typescript.yml`) | `PARTIAL` | Draft PR #78 opened 22 Dec (never to be merged without the owner). First CI run: secret scan PASS (after a reviewed false-positive entry, `4494c5e`), repo hygiene PASS, workflow lint PASS, dependency review PASS, design-tokens PASS, **mobile lint, type check and 532/532 tests PASS in CI**, **mobile dependency audit FAIL** (two high advisories: build-time `plist`, also on `main`, and test-tooling `parse5`, new on 22 Dec; decision D10). On the latest push (`b124f67`) lint, type check and all 561 tests pass in CI. |
| Android release build (APK/AAB) | `NOT RUN` | No `eas` CLI or Android device connected here (OG-09). |
| iOS build, Simulator, iPhone | `NOT RUN` | No Xcode; Apple Developer account pending (CAT-D-05). |
| Live backend integration | `NOT RUN` | Backend PRs not merged (OG-10). All tests use mocked HTTP. |
| Real ERP data | `NOT RUN` | Synthetic fixtures only; real schema not supplied. |
| Poor network on a phone (airplane mode, 3G) | `NOT RUN` | Needs a device. Covered only by simulated failures in Jest. |
| TalkBack / VoiceOver, 320 dp, 200% text | `NOT RUN` | Needs a device; Jest layout checks planned in M5. |
| Privacy screen in Recents / app switcher | `NOT RUN`, and the current JS mask is not expected to pass | CR-04: needs a native package pin. |
| Startup time, memory, crash-free rate (NFR targets) | `NOT RUN` | Needs release builds on devices. |
| Signed release, store listing, restore drill | `NOT RUN` | Owner accounts and sign-off required. |

## 4. Release gate checklist (from `docs/QUALITY-GATES.md` and `docs/RELEASE-CHECKLIST.md`)

| Gate | State |
|---|---|
| Protected CI green on the release commit | Not met |
| Human review and owner sign-off | Not met |
| Release build tested on a real Android phone | Not met |
| Release build tested on a real iPhone | Not met |
| Production API host configured | Not met (CR-06) |
| Native privacy screen | Not met (CR-04) |
| Signed builds, store accounts | Not met |
