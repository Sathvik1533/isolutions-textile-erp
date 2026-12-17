"""Unit tests for scripts/check_repo.py. Run: python3 -m unittest discover -s scripts -v"""

import tempfile
import unittest
from pathlib import Path

import check_repo as cr

GOOD_SHA = "3d3c42e5aac5ba805825da76410c181273ba90b1"


class EnvExampleTests(unittest.TestCase):
    def _check(self, content: str) -> list[str]:
        with tempfile.TemporaryDirectory() as d:
            Path(d, ".env.example").write_text(content)
            return cr.check_env_example(Path(d))

    def test_placeholders_pass(self):
        self.assertEqual(self._check("DJANGO_SECRET_KEY=change-me-local-only\nSENTRY_DSN=\n"), [])

    def test_real_looking_secret_fails(self):
        self.assertEqual(len(self._check("API_KEY=sk-live-abc123\n")), 1)

    def test_url_with_real_password_fails(self):
        self.assertEqual(len(self._check("DATABASE_URL=postgresql://u:hunter2@db:5432/x\n")), 1)

    def test_url_with_placeholder_password_passes(self):
        self.assertEqual(self._check("DATABASE_URL=postgresql://u:change-me@db:5432/x\n"), [])

    def test_non_secret_key_with_value_passes(self):
        self.assertEqual(self._check("LOG_LEVEL=INFO  # comment\n"), [])


class ForbiddenFileTests(unittest.TestCase):
    def test_env_and_keys_flagged(self):
        errors = cr.check_forbidden([".env", "services/core/.env.local", "certs/server.pem"])
        self.assertEqual(len(errors), 3)

    def test_env_example_allowed(self):
        self.assertEqual(cr.check_forbidden([".env.example", "README.md"]), [])


class ActionPinTests(unittest.TestCase):
    def _check(self, workflow: str) -> list[str]:
        with tempfile.TemporaryDirectory() as d:
            wf = Path(d, ".github", "workflows")
            wf.mkdir(parents=True)
            (wf / "ci.yml").write_text(workflow)
            return cr.check_action_pins(Path(d))

    def test_sha_pin_passes(self):
        self.assertEqual(self._check(f"steps:\n  - uses: actions/checkout@{GOOD_SHA} # v7\n"), [])

    def test_tag_pin_fails(self):
        self.assertEqual(len(self._check("steps:\n  - uses: actions/checkout@v4\n")), 1)

    def test_local_action_allowed(self):
        self.assertEqual(self._check("steps:\n  - uses: ./.github/actions/setup\n"), [])


class LinkTests(unittest.TestCase):
    def test_broken_and_valid_links(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            (root / "docs").mkdir()
            (root / "docs" / "A.md").write_text(
                "[ok](B.md) [anchor](#x) [web](https://example.com) [bad](MISSING.md)\n"
                "```\n[ignored](NOPE.md)\n```\n"
            )
            (root / "docs" / "B.md").write_text("# B\n")
            errors = cr.check_links(root, ["docs/A.md", "docs/B.md"])
            self.assertEqual(errors, ["broken link in docs/A.md: MISSING.md"])

    def test_reference_folder_excluded(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            (root / "reference").mkdir()
            (root / "reference" / "old.md").write_text("[x](gone.md)\n")
            self.assertEqual(cr.check_links(root, ["reference/old.md"]), [])


if __name__ == "__main__":
    unittest.main()
