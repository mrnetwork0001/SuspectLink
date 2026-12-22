# SuspectLink: requirement-change traceability for Jira and Confluence

**Edit one sentence in a Confluence spec, and every Jira story and test that was verified against the old sentence is still marked Done and Passed. Nothing tells the team. An auditor finds it months later.**

SuspectLink is an Atlassian Forge app for teams working under IEC 62304, ISO 26262, 21 CFR Part 11 / 820.30 and SOC2. It fingerprints every requirement in your Confluence specs with SHA-256 and traces requirements to Jira stories and tests. When a requirement changes, it marks exactly the work verified against the old text as **SUSPECT** and tells the owners in Jira. It refuses release until someone re-verifies that work with a signed, evidence-backed record. The Rovo agent and the MCP server give the same answer in Rovo chat and in coding agents such as Cursor or Claude Code.

![Spec change cascade](docs/images/02-spec-change-cascade.png)

## What happens when a spec changes

1. A product owner edits `REQ-101` on a Confluence spec page and publishes (120 mL/hr → 150 mL/hr).
2. The Confluence `avi:confluence:updated:page` event reaches SuspectLink. It re-hashes each requirement on the page: `REQ-101` is now **DRIFTED** (`36e2dcfd17 ≠ 854d6f6a2e`).
3. Every story and test verified against the old hash becomes **SUSPECT**: here the firmware story and the bench test. The `REQ-102` branch is untouched.
4. Each SUSPECT Jira issue gets a comment showing the old and new requirement text, plus the `suspectlink-suspect` label. The issue panel shows **BLOCKED** to anyone opening it.
5. Rovo, and any coding agent that uses the MCP server, now gets `codeChangeBlocked: true` for those issues.
6. A V&V engineer re-runs the test and records the evidence (`HiL run #4821`). Their Atlassian account signs the record. Once every SUSPECT item is re-verified, the new requirement text becomes the approved baseline automatically.
7. Every step is appended to a SHA-256 hash-chained audit ledger. The audit dossier, which can be published to Confluence in one click, quotes the ledger head hash so later tampering is detectable.

| Jira issue panel | Confluence byline | Audit ledger |
| --- | --- | --- |
| ![Issue panel](docs/images/03-issue-panel.png) | ![Byline](docs/images/04-confluence-byline.png) | ![Ledger](docs/images/06-audit-ledger.png) |

## How it decides

| Status | Rule |
| --- | --- |
| `DRIFTED` | The requirement's current text hash ≠ its approved baseline hash (edited or deleted on the page). |
| `SUSPECT` | A story or test's recorded verification hash for an upstream requirement ≠ that requirement's current hash. This also catches the case where a spec is reverted after work was re-verified against the changed text. |
| `UNVERIFIED` | No verification test is reachable from the requirement. |
| `ORPHANED` | A story or test is not traced to any requirement (warning only). |
| `RETIRED` | The requirement was removed from the spec and the removal has been approved. |

**The release gate is REFUSED** if any item is DRIFTED or SUSPECT, a HIGH or CRITICAL requirement is UNVERIFIED, or the audit ledger hash chain does not verify.

Hashing collapses whitespace first, so Confluence reflowing a paragraph is not a change. Any change to words, numbers or punctuation is.

**Re-verification rules**, enforced in the engine, so they apply equally to the UI, Rovo and MCP:
- It must be signed by an authenticated Atlassian account.
- Evidence must be something an auditor can look up: a URL, a run, build or job ID, `#123`, or an issue key. "ok" and "looks fine" are rejected.
- Only SUSPECT items can be cleared. A changed requirement cannot be approved while anything downstream is still SUSPECT. A coverage gap cannot be signed away: you have to trace a test.

## Conventions

**Confluence:** one requirement per paragraph, list item or table row. The ID comes first; the severity is optional.

```
REQ-101: Maximum continuous flow rate MUST NOT exceed 120 mL/hr …
REQ-102 [CRITICAL] — Dosing logs MUST be retained for 7 years …
| REQ-103 | HIGH | Session tokens MUST expire after 15 minutes … |
```

IDs can start with `REQ`, `SRS`, `SYS`, `SWR`, `HAZ` or `SR`. Clause references such as `IEC 62304 §5.5.3`, `ISO 26262-6`, `21 CFR 820.30(g)` and `SOC2 CC8.1` are picked up from the requirement text. IDs mentioned mid-sentence and inside code blocks are ignored.

**Jira:**
- Label an issue `REQ-101` to trace it to that requirement.
- Issues whose type contains "Test", or that carry the label `verification-test`, are tests.
- A test linked (any link type) to a traced story verifies that story.
- A test labelled `REQ-101` verifies the requirement directly.

## Surfaces

| Module | What it does |
| --- | --- |
| `jira:projectPage` **SuspectLink Traceability** | Release gate, KPIs, traceability graph, inspector with spec diff and signed re-verification, spec sources, live MCP response, audit ledger, dossier. |
| `jira:issuePanel` **SuspectLink Drift Guard** | Whether this issue can be merged, why, the requirement diff, and re-verification in place. |
| `confluence:contentBylineItem` | Status of each requirement on the spec page, and one-click tracking of a page. |
| `trigger` | `avi:confluence:updated:page` re-hashes tracked pages. `avi:jira:created/updated:issue` re-traces on label, link or ownership changes, and ignores its own label toggles. |
| `scheduledTrigger` (hourly) | Re-checks every tracked page and project, because Confluence events can arrive late or not at all. |
| `rovo:agent` **SuspectLink Compliance Auditor** | Release and impact questions, with clause and hash evidence; records re-verification only with user-supplied evidence. |
| `rovo:skill` `suspectlink-taint-auditor` | The audit playbook ([SKILL.md](skills/suspectlink-taint-auditor/SKILL.md)). |
| `rovo:mcp` **SuspectLink Compliance MCP** | `check-compliance-impact`, `get-traceability-gaps`, `verify-audit-trail`, `clear-suspect-link` for Cursor, Claude Code and other MCP clients. |

The Teamwork Graph is queried as the signed-in user, `atlassianUserAssignedJiraWorkItems`, to build **your re-verification queue**: the SUSPECT items assigned to you. If the Teamwork Graph is unavailable, the queue falls back to the Jira assignee recorded at the last sync, and the UI says which source it used.

For coding agents, add this rule to `CLAUDE.md` or `.cursorrules`:

```
Before changing code for a Jira issue, call the SuspectLink check-compliance-impact tool
with the issue key. If codeChangeBlocked is true, stop, show the verdict and remediation
to the user, and do not edit code until the item has been re-verified.
```

## Architecture

```mermaid
flowchart LR
  CF["Confluence spec pages"] -- "page updated event / hourly re-check" --> SYNC
  JI["Jira issues (labels, links)"] -- "issue events / sync" --> SYNC
  SYNC["Sync services (asApp for events, asUser for people)"] --> ENG["Taint engine (pure, deterministic)"]
  ENG <--> KVS[("Forge KVS: graph + hash-chained ledger")]
  ENG --> UI["Custom UI: project page, issue panel, Confluence byline"]
  ENG --> ROVO["Rovo agent + skill"]
  ENG --> MCP["rovo:mcp server → IDE agents"]
  ENG -- "comments + suspectlink-suspect label" --> JI
  TWG["Teamwork Graph (asUser)"] --> UI
```

- [`src/engine/taintEngine.js`](src/engine/taintEngine.js): pure functions. Parsing, hashing, evaluation, snapshots, signed re-verification and the ledger.
- [`src/services/`](src/services): Confluence, Jira, Teamwork Graph, storage and the dossier. All product calls go through one injectable client.
- [`src/index.js`](src/index.js): Custom UI resolvers. [`src/actions.js`](src/actions.js): Rovo/MCP actions. [`src/triggers.js`](src/triggers.js): events and schedule.
- [`static/war-room/`](static/war-room): React Custom UI, one bundle for all three surfaces, following the host's light or dark theme.

## Run it

Requirements: Node.js 24 (≥ 24.22.1) for the Forge CLI, an Atlassian developer site with Jira and Confluence, and Rovo enabled for the agent and MCP features.

```bash
npm install && npm --prefix static/war-room install
npm run verify                 # manifest schema check + 62 tests + UI build
npm run forge -- login
npm run forge -- register      # writes your app id into manifest.yml
npm run deploy                 # verify, then forge deploy
npm run forge -- install --site <your-site>.atlassian.net --product jira
npm run forge -- install --site <your-site>.atlassian.net --product confluence
```

> If Foundry's `forge` is also on your `PATH`, always use `npm run forge -- …` so the Atlassian CLI is the one that runs.

### Try it in two minutes on a fresh site

1. Open **Jira → your project → Apps → SuspectLink Traceability**. You start on demo data. Click `REQ-101`, then **Simulate a spec edit** to see the cascade.
2. **Sources → Create a sample spec page in Confluence**, then **Create demo stories & tests**. Both are now real Atlassian content, traced.
3. Open the sample page in Confluence, change `120 mL/hr` to `150 mL/hr`, and publish. Within moments the two linked Jira issues are SUSPECT, commented and labelled.
4. Open one of them: the **Drift Guard** panel says BLOCKED. Record evidence such as `HiL run #4821` there, or ask the **SuspectLink Compliance Auditor** in Rovo: *"Is this project safe to release?"*

### Local preview (no Atlassian site needed)

```bash
npm run preview                # landing page: http://localhost:4173  ·  app: http://localhost:4173/demo
```

The root URL serves the product landing page ([site/index.html](site/index.html)); its **Launch app** button opens the live preview at `/demo`. The preview runs the real resolvers, triggers and engine against in-memory storage and fake Jira and Confluence APIs. A collapsible sidebar switches between the project page, issue panel, byline and evidence tabs, simulates Confluence spec edits (firing the real page-update trigger), shows the comments SuspectLink posts to Jira, and keeps a live release-gate card in view.

## Tests

`npm test` runs 62 deterministic tests with `node:test`. They cover the engine rules, Confluence parsing, ledger tamper and re-hash detection, Jira trace mapping and write-back, Rovo action context and identity checks, Teamwork Graph fallback, dossier escaping, and an end-to-end loop (link spec → trace Jira → edit page → event → Jira flagged → signed clearance → baseline promoted → ledger intact) against [fake Atlassian APIs](tests/helpers/fakeAtlassian.js). `npm run validate` checks `manifest.yml` against the schema bundled with the installed Forge CLI.

## Limitations and honest notes

- **The ledger is tamper-evident, not tamper-proof.** Anyone with write access to the app's storage could rebuild the whole chain. That is why the dossier quotes the head hash: a published dossier can later prove that the stored ledger was rewritten.
- **Signatures are attributable, not a validated 21 CFR Part 11 e-signature system.** A record carries the signer's account, time, meaning and evidence, but there is no re-authentication step and no validation package.
- Requirements are recognised by convention (ID first, as shown above). Free-form prose without IDs is not tracked.
- Jira tracing uses labels and issue links. A project with more than 500 labelled issues is traced only in part (search is capped).
- The traceability graph for one project is stored as a single KVS value (240 KiB limit). Saving refuses with a clear error rather than truncating.
- The Teamwork Graph query uses the Teamwork Graph API preview. When it is unavailable, the personal queue falls back to the Jira assignee.
