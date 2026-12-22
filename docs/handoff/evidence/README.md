# Evidence folder

Git is the record. Chat is not. Everything an agent or reviewer did must be a file in a commit.

| What | Where | Who writes it |
|---|---|---|
| Task handoff (one per task) | `evidence/<TASK-ID>.md`, committed on the task branch | The implementation agent |
| Session handoff | `evidence/SESSION-<date>-<agent>.md` | Any agent at the end of a session |
| Review verdict | `../CLAUDE_REVIEW_FINDINGS.md` and the control file queue | Claude |
| Device test run | `evidence/device/<date>-<platform>-<build>.md` | Whoever ran the test |

A task without its evidence file counts as unreviewed. The queue (task registry) is `../SHARED_ENGINEERING_CONTROL.md` section 12.
