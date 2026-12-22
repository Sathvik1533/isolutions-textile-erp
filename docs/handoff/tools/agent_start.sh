#!/usr/bin/env bash
# Owner runs this once per task, in a clone of the repository on branch agent/antigravity-implementation.
# It creates the agent's own worktree and branch, then prints what to do next.
# Usage: agent_start.sh <TASK-ID> <slug> <BASE-sha> [worktrees-folder]
set -eu
[ "$#" -ge 3 ] || { echo "usage: $0 <TASK-ID> <slug> <BASE-sha> [worktrees-folder]" >&2; exit 2; }
id=$1; slug=$2; base=$3; root=${4:-"$(git rev-parse --show-toplevel)/../ISAI-worktrees"}
git fetch -q origin
git rev-parse --verify -q "$base^{commit}" >/dev/null || { echo "unknown BASE commit: $base" >&2; exit 2; }
git merge-base --is-ancestor "$base" origin/agent/antigravity-implementation || { echo "BASE is not on origin/agent/antigravity-implementation" >&2; exit 2; }
branch="task/$id-$slug"
git show-ref --verify -q "refs/heads/$branch" && { echo "branch $branch already exists" >&2; exit 2; }
mkdir -p "$root"; dir="$root/$id"
[ -e "$dir" ] && { echo "$dir already exists" >&2; exit 2; }
git worktree add -q -b "$branch" "$dir" "$base"
echo "worktree: $dir"
echo "branch:   $branch   base: $(git rev-parse "$base")"
echo
echo "Next:"
echo "  1. bash $dir/docs/handoff/tools/agent_env_check.sh"
echo "  2. cd $dir   (and run: nvm use 24)"
echo "  3. start OpenCode in that folder; paste docs/handoff/AGENT_PROMPT_SHORT.md; say: take task $id"
echo "  4. when the agent says it is finished, in the same folder run:"
echo "     bash docs/handoff/tools/agent_finish.sh $(git rev-parse --short "$base") <allowed paths from the packet> --run-checks"
