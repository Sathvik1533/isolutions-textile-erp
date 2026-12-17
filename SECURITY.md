# Security policy

This repository holds the design baseline and source for the iSolutions Textile ERP platform.
Detailed engineering security requirements live in [docs/SECURITY.md](docs/SECURITY.md) and [docs/PRIVACY-COMPLIANCE.md](docs/PRIVACY-COMPLIANCE.md).

## Reporting a vulnerability
- **Do not open a public issue** for a security problem.
- Use GitHub's private vulnerability reporting ("Security" tab → "Report a vulnerability") on this repository.
- Include: affected component, steps to reproduce, impact, and any proof of concept. Do not include real customer data.
- Target response: triage within 24 hours for critical issues (NFR N20). This is a goal, not a contractual SLA.

## Rules for contributors and coding agents
- Never commit secrets, tokens, passwords, `.env` files, signing keys or real customer/ERP data. `.env.example` holds placeholders only.
- Secret scanning (Gitleaks) runs on every push and pull request. A finding blocks merge until resolved.
- If a secret is committed: treat it as leaked. Rotate it first, then remove it from history. Deleting the file is not enough.
- No production credentials are available to CI or to AI coding agents.

## Supported versions
No release exists yet. All code is pre-release (milestone M0/M1).
