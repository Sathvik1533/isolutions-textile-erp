# Mobile Device and Release Test Procedure

- **Date:** 22 Dec 2026. **Purpose:** the reproducible steps that turn "unit tested" into "device tested". Until someone follows these and attaches evidence, every milestone stays at "not device tested". A simulator run is **not** a physical-device run; record which one it was.
- **Owner plan (22 Dec):** the 1 TB external SSD (Seagate) will be connected on 23 Dec. The owner can install Xcode and the iOS Simulator, and can also connect real Android and iOS phones. All three paths are supported below.
- **Related:** [MOBILE_V1_PRODUCTION_READINESS_CHECKLIST.md](./MOBILE_V1_PRODUCTION_READINESS_CHECKLIST.md) section D, [OPEN_OWNER_DECISIONS_REGISTER.md](./OPEN_OWNER_DECISIONS_REGISTER.md) D6 and D8.

## 1. What this Mac has today (checked 22 Dec 2026)

| Tool | State |
|---|---|
| `adb` (Android Debug Bridge) | Installed; **no phone connected** |
| Xcode | **Not installed** (command-line tools only); no iOS Simulator |
| `eas` (Expo build CLI) | Not installed |
| Java | 24 installed. No Gradle, no Android SDK folder found |
| Mobile project | Managed Expo; **no `android/` or `ios/` folders** yet, so a native build needs Expo's prebuild step first |
| Disk | Internal disk about 11 GiB free. RAM 8 GiB |

## 2. Which path to take first (recommendation)

| Path | Needs | Disk and RAM cost | What it proves | Order |
|---|---|---|---|---|
| **A. Real Android phone over USB** | A phone, USB cable, `adb`, an Android build (cloud EAS or local SDK) | Smallest. A cloud EAS build needs no local SDK. | Real touch, real network, TalkBack, Recents screen, memory, startup | **First** |
| **B. iOS Simulator (Xcode)** | A Mac with a full Xcode install | Xcode plus one simulator runtime is tens of GB. **Must go on the SSD or free internal space first.** Simulator plus Ollama together is too much for 8 GiB RAM. | Layout, VoiceOver basics, navigation, text size | Second |
| **C. Real iPhone** | An iPhone, cable, Xcode, an Apple ID. TestFlight needs the paid Apple Developer Program (project note: about $99 a year). | Same as B | The only valid proof for the iOS app switcher, haptics, real network and TestFlight | Third |

Plain advice: do A on 23 Dec. It is the cheapest path and gives the most evidence. Install Xcode only on the SSD (APFS format, not exFAT or NTFS), and only when you are ready to spend a session on iOS. Never run Ollama and the simulator at the same time.

## 3. One-time setup per path

**A. Android phone**
1. On the phone: Settings, About phone, tap Build number seven times; then Developer options, enable USB debugging.
2. Connect the cable; accept the "Allow USB debugging" prompt.
3. Check `adb devices`: the phone must show as `device` (not `unauthorized`).
4. Build an installable app. Two routes (confirm the exact command against the Expo and EAS docs for SDK 58 before running):
   - Cloud: install `eas-cli` (needs an Expo account), then `eas build --profile preview --platform android`; install the resulting file with `adb install <file>.apk`. Free cloud builds can queue.
   - Local: needs the Android SDK and Gradle (not installed). Heavy on disk; skip unless the cloud route is blocked.
5. The app needs a backend address. Set `EXPO_PUBLIC_API_BASE_URL` for the build profile. **Do not guess a server.** Until the owner names a production host (D6), use a development or staging address the owner provides, or test only the mock mode in a development build. A release build without a host stops with `CONFIG_ERROR`; that is intended.

**B. iOS Simulator**
1. Install full Xcode (App Store or developer.apple.com) onto the SSD; open it once and accept the licence; `xcode-select -s <path to Xcode>/Contents/Developer`.
2. Download one iOS Simulator runtime only (Xcode, Settings, Platforms). Choose a small device such as iPhone SE for the 320-point width test.
3. Build: `eas build --profile preview --platform ios --simulator` (cloud) or Expo prebuild plus a local Xcode build. Install by dragging the build into the simulator.
4. macOS must be new enough for the Xcode version; check the Xcode download page first (not verified here).

**C. Real iPhone**
1. Free Apple ID: development builds can run on your own device with short-lived signing (verify current limits). TestFlight and store distribution need the paid programme (CAT-D-05).
2. Trust the developer profile on the phone; enable Developer Mode.
3. Install via Xcode or an EAS internal-distribution build.

## 4. Test script (run each line; record pass or fail with a screenshot or a short screen recording)

| # | Test | Android phone | iOS Simulator | iPhone |
|---|---|---|---|---|
| 1 | Cold start to login screen; note seconds | Yes | Yes (timing not valid) | Yes |
| 2 | Sign in, choose company/branch/outlet/year, reach Reports | Yes | Yes | Yes |
| 3 | Open a report, press Search, scroll, group, drill | Yes | Yes | Yes |
| 4 | Airplane mode during a load: offline banner appears; recovery on reconnect; saved list shows with its time; after a `403` no saved data is shown | Yes | Simulator uses the Mac's network; limited | Yes |
| 5 | Leave a screen while a search runs: request is cancelled, no error flashes | Yes | Yes | Yes |
| 6 | Sign out: the next user sees none of the previous user's data | Yes | Yes | Yes |
| 7 | Smallest width: Android `adb shell wm size` to a narrow size (restore after!); iOS Simulator iPhone SE | Yes | Yes | n/a |
| 8 | System text size at maximum (200%): nothing is cut off; every button is still tappable | Yes | Yes | Yes |
| 9 | Screen reader (TalkBack on Android, VoiceOver on iOS): every control is announced, order makes sense, errors are announced | Yes | VoiceOver on simulator is limited | Yes |
| 10 | Recents or app switcher: the report is hidden (CR-04; only valid after D2 is approved and the package is wired) | Yes | Not a valid proof | Yes |
| 11 | AI tab shows the credit balance, and an error with Retry when offline | Yes | Yes | Yes |
| 12 | Ten open and close cycles: no crash; memory stays steady (Android Studio profiler or `adb shell dumpsys meminfo`) | Yes | Not valid | Yes |

## 5. Recording evidence

One file per run in `docs/handoff/evidence/device/`, named `<date>-<platform>-<build>.md`: build identifier and commit SHA, device model and OS version, API host used (or "mock"), each test number with PASS / FAIL / NOT RUN, and links or file names for screenshots. A line without evidence stays NOT RUN. Any failure becomes a finding in [CLAUDE_REVIEW_FINDINGS.md](./CLAUDE_REVIEW_FINDINGS.md).

## 6. Release configuration (no guessing)

- `eas.json` has `preview`, `production` and `device-gate` profiles. `preview` and `production` carry **no** `EXPO_PUBLIC_API_BASE_URL`, so those builds fail closed.
- When the owner names the production host (D6): set `EXPO_PUBLIC_API_BASE_URL` for `production` (HTTPS only), run a build, and complete section 4 against it.
- `DEVICE_GATE=1` belongs to the `device-gate` profile only. A test enforces this; do not copy it into other profiles.
- Do not put any key or token in `eas.json`; secrets go in the EAS secret store.
