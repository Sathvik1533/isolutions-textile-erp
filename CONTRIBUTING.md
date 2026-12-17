# Contributing

Applies to humans and AI coding assistants (Claude Code, Codex, others). Read [AGENTS.md](AGENTS.md) first.

## Start of every session
1. `git status`, `git branch --show-current`, `git log --oneline -5`.
2. Read [HANDOFF.md](HANDOFF.md) "Engineering checkpoint" and [docs/PROGRESS.md](docs/PROGRESS.md).
3. Never overwrite or reset uncommitted work you did not create. Ask first.

## Branches
- `main` is protected. No direct pushes.
- One task per branch: `<type>/<task-id>-<short-name>`, for example `feat/T04-mock-verifier`, `chore/T00-m0-foundation`.

## Commits
- Format: `type(scope): description` — types: `feat`, `fix`, `refactor`, `docs`, `test`, `chore`, `ci`.
- One logical change per commit. Never commit broken code or secrets.

## Pull requests
- Use the PR template. Map the PR to a task ID and NFR IDs.
- Paste actual test/scan output, or write **NOT RUN** with the reason. Never claim a check passed if it did not run.
- All required CI checks green + one human review before merge.

## Definition of done
See [AGENTS.md](AGENTS.md#definition-of-done) and [docs/QUALITY-GATES.md](docs/QUALITY-GATES.md). Update PROGRESS.md, TASKS.md and the HANDOFF checkpoint in the same PR.
