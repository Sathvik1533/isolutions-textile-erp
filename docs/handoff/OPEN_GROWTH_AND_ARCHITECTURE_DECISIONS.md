# Open Growth and Architecture Decisions

- **Date:** 22 Dec 2026. Only genuine owner decisions (Category C). Each has a recommendation so the owner can answer in one word. Work that does not depend on them continues. Existing Mobile decisions stay in [OPEN_OWNER_DECISIONS_REGISTER.md](./OPEN_OWNER_DECISIONS_REGISTER.md) and [MOBILE_V1_IMPLEMENTATION_COMPLETION_REPORT.md](./MOBILE_V1_IMPLEMENTATION_COMPLETION_REPORT.md) §4; this file adds only the new ones.

| ID | Decision | Recommendation | Unblocks | Blocks meanwhile |
|---|---|---|---|---|
| GD-01 | Who can invite whom? (only company admin invites own staff, or also outside parties) | Admin invites own staff only in V1. No outside parties. | GP-02, GP-07 | Nothing in Mobile |
| GD-02 | Allow expiring share links, or recipients must sign in? | V1: no public links. Send an approved summary through WhatsApp/email (F09 as already approved). Revisit links after a threat model. | GP-01 links | Nothing; F09 internal part proceeds |
| GD-03 | Which textile handoff first (job-worker, dyeing house, agent) and which fields may leave the company? | Mama names one real workflow and one real customer; I write the data-sharing matrix and threat model from that. | GP-03 | Nothing |
| GD-04 | Retention period for share and invitation audit records | You and your advisor set the periods (legal and tax matter). Engineering will make them configuration values with no default baked into code. | GP-01, GP-02 | Nothing |
| GD-05 | May a customer-approved feedback message include a screenshot? | No in V1 (text only) | GP-12 | Nothing |
| GD-06 | Confirm: referral rewards and discounts are out until you approve commercial terms | Yes (already your stated direction) | GP-09 | Nothing |
| GD-07 | Confirm OD-18 over the Pack's "separate repositories" line | Yes, OD-18 stands | Closes conflict item 2 | Nothing |
| GD-08 | Which free or paid cloud model providers may you use? (The repo is public, so source is not secret; the risk is secrets, customer data and unpublished documents, plus each provider's training and logging terms.) | Local models by default. Name each cloud provider you accept before any agent uses it. Never send keys, customer data or local-only documents. | Multi-model workflow, §6 of the operating policy | Cloud agents on this repo |
| GD-09 | External SSD: is it connected? It was not visible on this Mac during this check | Connect it before pulling any model (internal disk is 95% full, 11 GiB free) | Local model setup | Local models |

Carried over unchanged and still the biggest blockers for Mobile: AI task mapping (decision 8), the three package pins, production API host, Mama's chart definitions, backend merge order, R2, and the PR #75 commit.
