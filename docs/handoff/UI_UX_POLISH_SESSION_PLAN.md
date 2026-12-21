# UI/UX Polish Session Plan (dedicated Claude Code session)

- **Owner intent, 22 Dec 2026:** after the agents deliver working functionality, one dedicated session raises the app to a premium, fast, glanceable experience, using design connectors and reference sites for inspiration. Quick-commerce apps such as Zepto and Blinkit are named as the quality bar for speed and clarity.
- **Status:** `PLANNED`. It starts only after the screens it polishes are functionally stable and reviewed.

## 1. Prerequisites (so polish never breaks behaviour)

1. Functional freeze per screen: tests pass, Claude review done, `testID`s and accessibility labels recorded.
2. Agents must keep presentation separate from logic and use theme tokens only (rule M18 in the agent prompt). Polish then changes tokens and presentational components, not logic.
3. The accessibility guards (MOB-A1) and the full test suite run before and after every change.
4. Before and after screenshots for each screen, on a small phone width and at maximum text size.

## 2. Tools and what still has to be set up

| Need | State on 22 Dec | Action |
|---|---|---|
| Figma connector | Needs authorization (not signed in) | Owner authorizes it in the claude.ai connector settings; Claude cannot do the sign-in. |
| Canva connector | Available | Optional for visual assets. |
| Browsing reference sites | The browser tools failed to connect this session (timed out) | Owner restarts or reconnects the browser tools before that session; otherwise supply screenshots of the reference screens. |
| Real device or simulator | Not connected yet | Follow [MOBILE_DEVICE_AND_RELEASE_TEST_PROCEDURE.md](./MOBILE_DEVICE_AND_RELEASE_TEST_PROCEDURE.md). Polish judged only on a screenshot of the code is not enough. |
| The owner's design rules file | Kept outside the repo | Claude reads it first in that session (the owner's global instruction requires it for any frontend work). |

## 3. Scope of the polish (an ERP for textile owners, not a grocery app)

Take from the reference apps the **principles**, not their look or brand: instant feedback (skeletons under 300 ms), one clear primary action per screen, thumb-reachable controls, glanceable numbers first and detail on demand, calm motion with meaning (the project has `react-native-reanimated`), haptics where the app already uses them, helpful empty states. Do **not** copy another product's layout, colours, copy or assets.

Dense report grids must stay legible; speed and accuracy beat decoration. Anything that reduces text size support, touch targets or contrast below the NFR N12 targets is rejected.

## 4. Order of work

1. Home and Reports list (first impression). 2. Report screen and grid. 3. AI tab and credit balance. 4. Context and login. 5. Exports, sharing, sessions when built. 6. Motion and haptics pass. 7. Full accessibility and device pass.

## 5. Exit

Reviewed by Claude, screenshots attached, tests green, accessibility guards green, and a device run recorded. The owner accepts the look; Claude does not.
