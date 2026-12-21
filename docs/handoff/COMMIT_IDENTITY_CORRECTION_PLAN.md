# Commit Identity Correction Plan (PROPOSED; no rewrite performed)

- **Status:** `PROPOSED`. Requires the owner's separate written approval before any step that changes shared history.
- **Affected commit:** `1557d8b` on branch `agent/antigravity-implementation` (pushed 22 Dec 2026). Its author email is a personal Gmail address, not the work identity used by the other commits on that branch. The address is deliberately not repeated in this file.
- **Exposure:** the repository is public. The commit's author and committer metadata are visible to anyone who opens the commit, and to anyone who clones the repository. GitHub's cache and any forks or clones made since the push keep the original metadata, so a rewrite cannot remove it everywhere.
- **Options:**
  1. **Accept and prevent going forward (recommended first):** turn on GitHub's "Keep my email addresses private" setting, and set the Git author to the GitHub noreply address for future commits. Nothing is rewritten.
  2. **Rewrite the single commit (only with approval):** change the author on `1557d8b` and everything after it.

## Procedure for option 2 (only after approval)
1. Backup: `git bundle create ~/ISAI-backups/agent-<date>.bundle --all` and verify with `git bundle verify`.
2. Confirm nobody else has pulled the branch: ask the owner, check open PRs and collaborators.
3. Create a corrected commit locally: `git rebase -r --exec 'git commit --amend --no-edit --reset-author' 1557d8b^` (the reset-author flag uses the current configured identity). Check the result with `git log --format='%h %an <%ae>' -8`.
4. Push with a lease so it only succeeds if the remote is unchanged: `git push --force-with-lease=agent/antigravity-implementation:1557d8b origin HEAD:agent/antigravity-implementation`. Never plain `--force`.
5. Verify: `git log` on the remote shows the new author; CI runs on the new head; the old commit is no longer on the branch.
6. Rollback: `git push --force-with-lease origin <old-head>:agent/antigravity-implementation` using the backup bundle.

## Limits
- Pull requests keep the old commit SHAs in their history and events; GitHub shows the original author in cached views for a time.
- Forks, clones and archives made before the change keep the old metadata. Only the owner can ask GitHub support to purge cached objects.
- Rewriting changes every later SHA on the branch, so the handoff files that cite SHAs must be updated afterwards.

## Future commits
Configure with the GitHub noreply address that matches the account, `git config user.email`, before the first commit. Verify with `git log -1 --format='%an <%ae>'` before every push.
