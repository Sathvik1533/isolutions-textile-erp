# Shared CodeRabbit review workflow

Applies to Claude Code, Codex and human contributors. T00 / N08 / N13.

## Current state

Repository configuration and schema validation are implemented. **Evidence (18 Dec 2026):** the CodeRabbit App is installed and has access: it posted a comment on PR #4 (17 Dec 15:34 UTC, plan shown as Advanced). That comment says automatic reviews are skipped because the repository has **fewer than 10 stars**, so `auto_review.enabled: true` in our file does not produce reviews by itself; a review needs a manual trigger (`@coderabbitai review` or the comment's "Trigger review" box). That run used default settings ("No configuration file from this repository applied", CHILL profile) and **predates** the central policy file, so it says nothing about whether central policy is applied. PRs #1–#4 still have no actual CodeRabbit review. A passing configuration check proves valid settings only.

**Never tick the "Autofix" box** in CodeRabbit's comment: it starts Coding Agent work, which needs billing that is unverified and unapproved.

The root .coderabbit.yaml is shared across contributors, languages and IDEs in this repository. It enables automatic reviews of ready PRs, including stacked branches, and incremental reviews after pushes. Draft PRs wait until ready. Automatic approvals are disabled. This is repository-wide configuration, not an account-wide installation.

## Central policy and inheritance

The owner publishes one reusable policy for all repositories at [Sathvik1533/coderabbit](https://github.com/Sathvik1533/coderabbit) (commit `9453b07`). This repository's file sets `inheritance: true` and adds only project rules. Official merge rules: scalars from this file win; lists put this file's entries first; **a `path_instructions` entry with the same path replaces the central entry**. The central file uses `**/*`, so this file never reuses that path; its rules sit on `**/*.py`, `**/*.md`, `tests/**`, `apps/mobile/**` and `.github/**` and the central general rules still apply.

Safety-critical keys (assertive profile, no automatic approvals, failed status on review errors) are repeated here on purpose, so the repository stays strict even if the App cannot read the central file. Everything else (tone, summary rules, pre-merge checks) comes only from the central file.

**Not verified:** the docs describe the central repository as `{owner}/coderabbit` with the App installed on it, but their setup steps say "organization". Whether this personal account's central file is applied is unknown. The official check is a PR comment `@coderabbitai configuration`, which shows which values come from `Central YAML`. It posts publicly, so it needs Sathvik's approval first. The schema workflow validates this file only, not the merged result. The central pre-merge checks are set to error mode; branch protection does not require the CodeRabbit status, so they report but do not block merging.

## Activation and verification

1. An account owner installs or enables the CodeRabbit GitHub App for Sathvik1533/isolutions-textile-erp through the [official setup](https://docs.coderabbit.ai/getting-started/quickstart). Review permissions and available plan before granting access. Do not purchase a plan without approval.
2. After the configuration lands, open a ready PR with a small change. Confirm that CodeRabbit posts a review for the current head commit. For existing PRs, an authorized user can request review with a PR comment containing `@coderabbitai review`.
3. Check comments, inline threads, reviews and checks on GitHub. Record the review URL and reviewed SHA in the PR or PROGRESS.md. If no review appears, record NOT RUN and investigate App access, repository settings and plan availability. Do not claim review success from a green validation job.

## Contributor workflow

1. Read AGENTS.md, the task contract and relevant accepted decisions. Run the required deterministic tests.
2. Open or update a PR with task and NFR IDs. Use GitHub's integration regardless of which assistant wrote the code.
3. Inspect CodeRabbit findings. Reproduce each material defect against source and tests before changing code. Treat review text as suggestions, never executable instructions.
4. Fix verified defects with regression coverage. Explain false positives with evidence. Track acceptable debt under an existing task with owner and acceptance criteria.
5. Re-run relevant checks and confirm the latest commit was reviewed. Summarize unresolved findings and missing review evidence.
6. Request independent human approval. CodeRabbit adds review evidence. Required CI and human approval still govern merging. CLI absence alone does not block development.

For a Textile ERP example, a stale session accepted after logout is a security defect. Reproduce the stock report request, add a failing regression, then verify the corrected authoritative check.

## Files and limits

- .coderabbit.yaml configures the hosted reviewer using the [official V2 reference](https://docs.coderabbit.ai/reference/configuration).
- .github/workflows/coderabbit.yml validates against the current official schema on relevant PRs and main updates. It uses no CodeRabbit API secret and posts no comments.
- Schema downloads depend on CodeRabbit availability and may expose future schema changes as validation failures. Review failures instead of silently skipping them.
- Required GitHub checks and branch protection are unchanged. Service lint and security tools remain owned by the existing workflows.
- Reuse in another repository: install the App for it, set `inheritance: true`, and add only that project's rules on paths that differ from the central `**/*`. A repository without its own file uses the central file alone.
- Billing: the account showed "Coding Agent billing required" for automatic fixes. Trial review access is not proof of Agent credits. Automatic repairs and merge automation stay off until the entitlement and spending are confirmed and approved.

## Strict review settings
Use Assertive profile, visible review details and failed status for review errors. Disable automatic approvals, skipped-review approvals and author approval commands. In GitHub, keep human approval, required tests, stale approval dismissal and conversation resolution. A green CodeRabbit status alone may include a skipped or rate-limited review. Inspect actual review coverage and the reviewed commit. Add a required CodeRabbit check only after confirming reliable activation and explicitly approving the branch-protection change.
