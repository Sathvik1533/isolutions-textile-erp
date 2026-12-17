#!/usr/bin/env python3
"""Repository hygiene checks for M0 (stdlib only, no third-party dependencies).

Checks:
  1. required   - baseline documents and policy files exist
  2. links      - relative Markdown links point to files that exist
  3. env        - .env.example contains placeholders only (no real-looking secrets)
  4. forbidden  - no secret-bearing files (.env, keys, keystores) are tracked
  5. pins       - every GitHub Action `uses:` is pinned to a full 40-char commit SHA

Usage:  python3 scripts/check_repo.py [repo_root]
Exit code 0 = all checks passed, 1 = at least one failure.
"""

from __future__ import annotations

import fnmatch
import re
import subprocess
import sys
from pathlib import Path

REQUIRED_FILES = [
    "README.md", "AGENTS.md", "CLAUDE.md", "HANDOFF.md", "PRD.md", "TECH-STACK.md",
    "STAGES.md", "MILESTONES.md", "SECURITY.md", "CONTRIBUTING.md",
    ".gitignore", ".editorconfig", ".env.example",
    ".github/pull_request_template.md", ".github/CODEOWNERS",
    "docs/DECISIONS.md", "docs/PROGRESS.md", "docs/TASKS.md", "docs/QUALITY-GATES.md",
    "docs/NFR-SLO.md", "docs/CICD.md", "docs/RELEASE-CHECKLIST.md",
    "docs/LEARNING.md", "docs/DATA-FLOWS.md", "docs/PRODUCTION-PATTERNS.md",
    "docs/SERVICE-INTEGRATION.md",
    "docs/AUTH-ARCHITECTURE.md", "docs/DESIGN-SYSTEM.md",
]

# Large historical snapshots are reference-only; their internal links point to Notion, not this repo.
LINK_CHECK_EXCLUDE = ["reference/*", "node_modules/*", ".git/*"]

FORBIDDEN_PATTERNS = [
    ".env", "*/.env", ".env.*", "*/.env.*", "*.pem", "*.key", "*.p12", "*.p8",
    "*.jks", "*.keystore", "*.mobileprovision", "credentials.json", "*/credentials.json",
]
FORBIDDEN_ALLOW = {".env.example"}

SECRET_KEY_HINT = re.compile(r"(SECRET|TOKEN|PASSWORD|PASSWD|API_KEY|PRIVATE|DSN)", re.I)
PLACEHOLDER_VALUE = re.compile(r"^(|change-me[\w-]*|<[^>]+>)$")
URL_WITH_PASSWORD = re.compile(r"://[^:/\s]+:([^@\s]+)@")
MD_LINK = re.compile(r"\[[^\]]*\]\(([^)\s]+)(?:\s+\"[^\"]*\")?\)")
USES_LINE = re.compile(r"^\s*-?\s*uses:\s*([^\s#]+)", re.M)
FULL_SHA = re.compile(r"@[0-9a-f]{40}$")


def tracked_files(root: Path) -> list[str]:
    """Files git would publish; falls back to a filesystem walk outside a git repo."""
    try:
        out = subprocess.run(
            ["git", "-C", str(root), "ls-files", "--cached", "--others", "--exclude-standard"],
            check=True, capture_output=True, text=True,
        ).stdout
        top = subprocess.run(
            ["git", "-C", str(root), "rev-parse", "--show-toplevel"],
            check=True, capture_output=True, text=True,
        ).stdout.strip()
        if Path(top).resolve() == root.resolve():
            return [line for line in out.splitlines() if line]
    except (OSError, subprocess.CalledProcessError):
        pass
    return [str(p.relative_to(root)) for p in root.rglob("*") if p.is_file() and ".git" not in p.parts]


def check_required(root: Path) -> list[str]:
    return [f"missing required file: {f}" for f in REQUIRED_FILES if not (root / f).is_file()]


def check_links(root: Path, files: list[str]) -> list[str]:
    errors = []
    for rel in files:
        if not rel.endswith(".md") or any(fnmatch.fnmatch(rel, p) for p in LINK_CHECK_EXCLUDE):
            continue
        text = (root / rel).read_text(encoding="utf-8", errors="replace")
        text = re.sub(r"```.*?```", "", text, flags=re.S)  # ignore code blocks
        for target in MD_LINK.findall(text):
            if re.match(r"^[a-z][a-z0-9+.-]*:", target, re.I) or target.startswith("#"):
                continue  # external URL, mailto:, or in-page anchor
            path_part = target.split("#", 1)[0]
            if not path_part:
                continue
            resolved = (root / rel).parent / path_part
            if not resolved.exists():
                errors.append(f"broken link in {rel}: {target}")
    return errors


def check_env_example(root: Path) -> list[str]:
    env = root / ".env.example"
    if not env.is_file():
        return []  # reported by check_required
    errors = []
    for n, raw in enumerate(env.read_text(encoding="utf-8").splitlines(), 1):
        line = raw.split("#", 1)[0].strip()
        if not line or "=" not in line:
            continue
        key, value = (part.strip() for part in line.split("=", 1))
        if SECRET_KEY_HINT.search(key) and not PLACEHOLDER_VALUE.match(value):
            errors.append(f".env.example:{n} {key} must be empty or a change-me placeholder")
        pw = URL_WITH_PASSWORD.search(value)
        if pw and not PLACEHOLDER_VALUE.match(pw.group(1)):
            errors.append(f".env.example:{n} {key} URL embeds a non-placeholder password")
    return errors


def check_forbidden(files: list[str]) -> list[str]:
    errors = []
    for rel in files:
        name = Path(rel).name
        if name in FORBIDDEN_ALLOW:
            continue
        if any(fnmatch.fnmatch(rel, p) or fnmatch.fnmatch(name, p) for p in FORBIDDEN_PATTERNS):
            errors.append(f"secret-bearing file must not be committed: {rel}")
    return errors


def check_action_pins(root: Path) -> list[str]:
    errors = []
    wf_dir = root / ".github" / "workflows"
    for wf in sorted(wf_dir.glob("*.y*ml")) if wf_dir.is_dir() else []:
        for ref in USES_LINE.findall(wf.read_text(encoding="utf-8")):
            if ref.startswith("./") or ref.startswith("docker://"):
                continue
            if not FULL_SHA.search(ref):
                errors.append(f"{wf.relative_to(root)}: action not pinned to a commit SHA: {ref}")
    return errors


def run(root: Path) -> dict[str, list[str]]:
    files = tracked_files(root)
    return {
        "required": check_required(root),
        "links": check_links(root, files),
        "env": check_env_example(root),
        "forbidden": check_forbidden(files),
        "pins": check_action_pins(root),
    }


def main(argv: list[str]) -> int:
    root = Path(argv[1] if len(argv) > 1 else ".").resolve()
    results = run(root)
    failed = False
    for name, errors in results.items():
        status = "PASS" if not errors else "FAIL"
        print(f"[{status}] {name}")
        for err in errors:
            print(f"    - {err}")
        failed |= bool(errors)
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
