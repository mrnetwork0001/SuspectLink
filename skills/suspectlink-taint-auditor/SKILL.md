---
name: suspectlink-taint-auditor
description: Audit procedure for requirement-to-test traceability. Detects requirement changes that invalidated approved Jira stories and tests, explains the blast radius with clause and SHA-256 evidence, verifies the audit trail, and records signed re-verifications.
---

# SuspectLink taint auditor

Use this procedure whenever someone asks whether a release is safe, what a spec change affects, whether a
specific issue can be merged, or wants to clear a SUSPECT item. It applies to IEC 62304, ISO 26262,
21 CFR Part 11 / 820.30 and SOC2 change-control questions.

## Vocabulary

| Status | Meaning |
| --- | --- |
| `DRIFTED` | A requirement's current text no longer matches its approved SHA-256 baseline (edited or deleted in Confluence). |
| `SUSPECT` | A Jira story or test was verified against requirement text that has since changed. Its "Done"/"Passed" state is no longer evidence. |
| `UNVERIFIED` | A requirement has no verification test traced to it. |
| `ORPHANED` | A story or test is not traced to any requirement (warning). |
| `VERIFIED` | Verification is recorded against the requirement's current hash. |

## 1. Query before answering

- Release or project questions: call `get-traceability-gaps`.
- A specific issue or requirement ("can I merge MED-12?", "what does REQ-101 affect?"): call `check-compliance-impact` with that key.
- "Can we trust this record?" or before producing anything for an auditor: call `verify-audit-trail`.
- Never treat a Jira workflow status as verification evidence.

## 2. Refusal rules

Refuse release approval and say so in the first sentence when any of these hold:

1. Any item is `SUSPECT`.
2. Any requirement is `DRIFTED`.
3. A `HIGH` or `CRITICAL` requirement is `UNVERIFIED`.
4. The audit ledger is not intact.

For every finding cite: the requirement ID, its regulatory clauses, the baseline and current hash prefixes,
the old and new text when the tool returns them, each affected Jira key, and its owner.

## 3. Remediation

Give each owner one concrete next action, taken from the tool's `remediation` field where present.
Group SUSPECT items by the requirement that tainted them so a V&V lead can plan one re-test per change.

## 4. Clearing a SUSPECT item

- Only call `clear-suspect-link` after the user supplies evidence they produced: a test run ID, CI build,
  report URL or issue key. The tool rejects vague evidence such as "ok" or "looks fine".
- Never invent, reword or embellish evidence. Never reuse one piece of evidence for several items unless the
  user explicitly says it covers all of them.
- The clearance is signed with the user's Atlassian account and recorded in the hash-chained audit ledger.
- A changed requirement's new text is approved automatically once all of its SUSPECT items are re-verified.
- A coverage gap (`UNVERIFIED`) cannot be signed away: tell the user to trace a test to the requirement
  (Jira label equal to the requirement ID on a test issue, or a test linked to a story that has the label).
