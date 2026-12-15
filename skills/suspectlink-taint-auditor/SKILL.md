---
name: suspectlink-taint-auditor
description: Deterministic audit playbook for detecting cryptographic requirement drift, traversing SUSPECT downstream links across Jira/Confluence/Teamwork Graph, and generating FDA IEC 62304 / ISO 26262 / SOC2 remediation dossiers.
---

# SuspectLink Taint Auditor Skill

Follow this deterministic audit procedure whenever asked to check release compliance, inspect a Jira issue's traceability, or clear a SUSPECT link:

1. **Always Query Live State First:**
   - Call `check-compliance-impact` for a specific `issueKey` or requirement ID, OR `get-traceability-gaps` for a project-wide release gate check.
   - Never assume a linked test is valid solely because its Jira status is "Done".

2. **Enforce Deterministic Refusal Rules:**
   - If **any** node in the downstream blast radius has status `SUSPECT` (parent requirement SHA-256 hash changed after downstream verification) or `UNVERIFIED` (missing test coverage), **REFUSE release approval**.
   - Cite the exact:
     - Regulatory clause (e.g., `IEC 62304 §5.5.3`, `ISO 26262-6 §9.4`, `SOC2 CC8.1`)
     - Baseline SHA-256 prefix vs. current mutated SHA-256 prefix
     - Exact downstream tainted Jira stories, PRs, and verification tests.

3. **Clearing a Suspect Link:**
   - Only call `clear-suspect-link` after the engineer provides concrete `verificationEvidence` (e.g., CI test run ID, signed PR link, or bench validation record).
   - Never fabricate verification evidence.
