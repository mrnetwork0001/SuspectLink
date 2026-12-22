# SuspectLink

[![Codegeist 2026 · Apps for Specialized Industries](https://img.shields.io/badge/Codegeist%202026-Apps%20for%20Specialized%20Industries-0c66e4)](https://codegeist2026.devpost.com/)
[![CI](https://github.com/mrnetwork0001/SuspectLink/actions/workflows/ci.yml/badge.svg)](https://github.com/mrnetwork0001/SuspectLink/actions/workflows/ci.yml)
[![Live on Atlassian Cloud](https://img.shields.io/badge/live-Atlassian%20Cloud%20%C2%B7%20Jira%20%2B%20Confluence-1f845a)](#what-runs-live)
[![Tests](https://img.shields.io/badge/tests-63%20of%2063%20pass-1f845a)](#measured)
[![Evidence scenarios](https://img.shields.io/badge/evidence%20scenarios-13%20of%2013%20pass-1f845a)](#measured)
[![Tamper cases](https://img.shields.io/badge/ledger%20tamper%20cases-5%20of%205%20detected-1f845a)](#measured)
[![Demo video](https://img.shields.io/badge/demo%20video-2%3A44%20%C2%B7%204K%20%C2%B7%20voice--over-0c66e4)](https://www.youtube.com/watch?v=LtMX41Fd16o)

**When one sentence changes in a Confluence spec, SuspectLink marks exactly the Jira stories and tests that were verified against the old text as SUSPECT, refuses the release gate, and tells the owners, the Rovo agent and the coding agent, until someone re-verifies that work with signed, lookup-able evidence.**

In regulated software every requirement has to be traced to the code that implements it and to the test that proves it. That matrix is correct on the day it is approved. Then a requirement is edited in Confluence (in our run, `120 mL/hr` became `150 mL/hr`), Jira still says *Done* and *Passed*, and nothing turns red until an auditor finds it. SuspectLink puts suspect links natively in Jira and Confluence, enforced by one deterministic engine.

> **What it means for the V&V engineer.** You open MED-500 in Jira and the Drift Guard panel says **BLOCKED**: REQ-101 changed, here is the old text struck through beside the new text. You re-run the bench test, type `HiL run #4821` into the panel, and sign it with your Atlassian account. When the last dependent item is cleared, the new requirement text becomes the approved baseline, the `suspectlink-suspect` label comes off the issues, and the audit ledger holds a hash-chained record of all of it.

**Demo video:** [YouTube, 2:44, 4K](https://www.youtube.com/watch?v=LtMX41Fd16o) · **Use it now:** [install on your Atlassian site](https://is.gd/dEtK8V) · **For judges** (#for-the-judges) · **Check every number** (#measured)

## Key links

| | |
| --- | --- |
| **Use it now** | [is.gd/dEtK8V](https://is.gd/dEtK8V) → Atlassian install page for app `1fba890f-7d17-4999-bfc7-32ad9fe5e271` (Jira + Confluence). Installed and running on `one-atlas-x5u9m.atlassian.net` |
| **For judges** | [For the judges](#for-the-judges) · [Testing instructions](docs/SUBMISSION.md) · [Demo script](docs/DEMO_SCRIPT.md) |
| **Demo video** | [youtube.com/watch?v=LtMX41Fd16o](https://www.youtube.com/watch?v=LtMX41Fd16o) · 2:44 · 3840×2160 · Public · Michael Onoja voice-over |
| **Built for** | IEC 62304, ISO 26262, 21 CFR Part 11 / 820.30 and SOC 2 teams on Jira and Confluence |
| **Privacy policy** | [gist.github.com/mrnetwork0001](https://gist.github.com/mrnetwork0001/7d5422b3661f3893ac773021486c6678) |
| **Repo** | `github.com/mrnetwork0001/SuspectLink` (private during the hackathon; access through the install link above) |

![SuspectLink war room after a spec change](docs/images/02-spec-change-cascade.png)

## What only SuspectLink does

- **Flags only the work verified against the changed text.** Every story and test stores the SHA-256 it was verified against, so unrelated branches stay green. In the evidence run 2 of 2 old-text items became SUSPECT and the REQ-2 branch stayed VERIFIED ([stats](docs/evidence/stats.json)).
- **Enforces the compliance rules in the engine, not the UI.** The same code refuses the Rovo agent, the MCP server and the Custom UI. Vague evidence (`ok`, `looks fine`, …) was rejected 6 of 6 times; clearing without an Atlassian identity was refused ([`validateEvidence`](src/engine/taintEngine.js)).
- **Turns re-verification into the new baseline, automatically.** Once the last downstream item is re-verified the requirement's current hash becomes its approved baseline; a revert after that is caught again ([`reverifyNode`](src/engine/taintEngine.js)).
- **Keeps a hash-chained audit ledger and publishes its head hash outside the app.** The dossier quotes the head hash; 5 of 5 tamper cases (edit, re-hash, delete, change actor, break a link) were detected ([`verifyLedger`](src/engine/taintEngine.js)).
- **Gives the same verdict in four places.** One engine feeds the Jira project page, the issue panel, the Confluence byline, a Rovo agent and an MCP server that share 4 tools ([manifest.yml](manifest.yml)).
- **Works with the way teams already write.** No new database or custom fields: one requirement per Confluence paragraph, list item or table row (6 ID prefixes, 4 clause families) and a `REQ-101` label on Jira issues.
- **Survives the real Confluence editor.** After a real page edit the editor wraps every table cell in `<p>`; [`storageToLines`](src/engine/taintEngine.js) reads tables row by row first, which is what made the live site return 3 of 3 requirements after an edit.

## Measured

Read on **22 Dec 2026, 13:25 UTC** from a fresh run of [`scripts/evidence/stats.mjs`](scripts/evidence/stats.mjs) (saved to [`docs/evidence/stats.json`](docs/evidence/stats.json)). It is a deterministic local run of the real engine and services against the in-memory fake Jira/Confluence APIs, **not** the live Atlassian site; nothing is excluded and no network is used.

| What | Measured |
| --- | --- |
| Requirements linked from a spec page | **2** |
| Jira issues traced to requirements | **3** |
| Gate before the edit (one requirement has no test) | **REFUSED**, coverage gap |
| Spec edit: requirement drifted | **REQ-1** `changed` |
| Items marked SUSPECT after the edit | **2 of 2** verified against the old text (`PUMP-1`, `PUMP-2`) |
| Jira issues commented and labelled `suspectlink-suspect` | **2 of 2** |
| Unrelated branch after the edit | **VERIFIED** (`PUMP-3`) |
| `codeChangeBlocked` for the SUSPECT story (MCP / Rovo action) | **true** |
| Vague evidence rejected | **6 of 6** |
| Lookup-able evidence accepted | **5 of 5** |
| Anonymous clear refused / vague-evidence clear refused | **yes / yes** |
| New text promoted to baseline after the last item cleared | **yes** |
| SUSPECT label removed, "re-verified" comment posted | **yes / yes** |
| Comments posted to Jira during the loop | **4** |
| Ledger entries after the loop / ledger valid | **11 / yes** |
| Whitespace-only edit treated as drift | **no** |
| Ledger tamper cases detected | **5 of 5** |
| Evidence scenarios passed | **13 of 13** |
| Unit + end-to-end tests (`npm test`, `node:test`) | **63 of 63** in 8 files |
| Keyless verification checks ([`verify.mjs`](scripts/evidence/verify.mjs)) | **10 of 10** |
| Forge module types declared / module + function entries | **9 / 21** |
| Rovo agent, skill and MCP tools pointing at declared actions | **4 tools, 4 actions** |

## Every Atlassian feature it uses

| Feature | What SuspectLink does with it | Where in the code |
| --- | --- | --- |
| `jira:projectPage` | "SuspectLink Traceability" war room: release gate, compliance score, cascade graph, inspector, sources, MCP response, ledger, dossier | [manifest.yml](manifest.yml) · resolvers `getGraphState`, `inspectNode`, `linkSpecPage`, `syncAll`, `clearSuspectNode`, `publishAuditDossier` in [`index.js`](src/index.js) |
| `jira:issuePanel` | "SuspectLink Drift Guard" inside a traced issue: BLOCKED/CLEAR, the diff, re-verification in place | resolver `getGraphState` (issue surface) in [`index.js`](src/index.js) · [`IssuePanel.jsx`](static/war-room/src/components/IssuePanel.jsx) |
| `confluence:contentBylineItem` | Status of each requirement on the spec page; one-click link of an untracked page | resolvers `getPageStatus`, `linkCurrentPage` in [`index.js`](src/index.js) · [`BylineView.jsx`](static/war-room/src/components/BylineView.jsx) |
| `trigger` (`avi:confluence:updated:page`) | Re-hashes a tracked page the moment it is published and flags newly SUSPECT work | [`onConfluencePageEvent`](src/triggers.js) → [`syncSpecPage`](src/services/confluence.js) |
| `trigger` (`avi:jira:created:issue`, `avi:jira:updated:issue`) | Re-traces on label, link or assignee changes; ignores changes that only toggle our own label | [`onJiraIssueEvent`](src/triggers.js), [`isTraceRelevant`](src/triggers.js) |
| `scheduledTrigger` (hourly) | Re-checks every tracked page and project, because page events can be late or missing | [`scheduledResync`](src/triggers.js) |
| Jira REST v3 (`/search/jql`, comments, labels, links, issues) | Reads labelled issues, writes the ADF comment and `suspectlink-suspect` label, creates demo stories and tests | [`searchProjectIssues`](src/services/jira.js), [`syncJiraTraceability`](src/services/jira.js), [`notifyTransitions`](src/services/jira.js), [`createDemoJiraIssues`](src/services/jira.js) |
| Confluence v2 API (pages, spaces) | Reads page storage format, creates the sample spec page and the audit dossier page | [`fetchSpecPage`](src/services/confluence.js), [`createSampleSpecPage`](src/services/confluence.js), [`publishDossierPage`](src/services/confluence.js) |
| Forge KVS | One graph per project, linked-page index, hash-chained ledger, 240 KiB size guard | [`loadGraph`](src/services/storage.js), [`saveGraph`](src/services/storage.js), [`appendLedger`](src/engine/taintEngine.js) |
| `rovo:agent` | "SuspectLink Compliance Auditor" with a release-auditor prompt and four actions | [manifest.yml](manifest.yml) · [actions.js](src/actions.js) |
| `rovo:skill` | Playbook other agents can invoke as a tool: when to check, never invent evidence | [`SKILL.md`](skills/suspectlink-taint-auditor/SKILL.md) |
| `action` × 4 (GET, GET, GET, UPDATE) | `check-compliance-impact`, `get-traceability-gaps`, `verify-audit-trail`, `clear-suspect-link` | [`actions.js`](src/actions.js) → [`compliance.js`](src/services/compliance.js) |
| `rovo:mcp` | Same four tools as an MCP server for Cursor, Claude Code and other clients | [manifest.yml](manifest.yml) · MCP tab in [`WarRoom.jsx`](static/war-room/src/components/WarRoom.jsx) |
| Teamwork Graph (`requestTeamworkGraph`) | "Your re-verification queue": the user's assigned Jira work intersected with SUSPECT items; falls back to the Jira assignee and says so | [`fetchAssignedIssueIds`](src/services/teamworkGraph.js), [`buildMyQueue`](src/services/teamworkGraph.js) |
| `asUser` / `asApp` | People's actions run as the user; events and the schedule run as the app | [`forgeClient`](src/services/atlassian.js) |

## Check it yourself in 90 seconds

1. **Use it.** Open the [install link](https://is.gd/dEtK8V) on an Atlassian Cloud site where you are an admin, open a Jira project → **SuspectLink Traceability**, and in **Sources** click **Create a sample spec page in Confluence** then **Create demo stories & tests**. Edit the page (`120 mL/hr` → `150 mL/hr`), publish, and watch REQ-101 go DRIFTED and the linked story and test go SUSPECT.
2. **Re-check the evidence locally.** `npm ci && node scripts/evidence/stats.mjs` prints the JSON behind the Measured table and exits non-zero if any of the 13 scenarios fails. It needs Node 24, no keys and no Atlassian site.
3. **Re-check the wiring and public links.** `node scripts/evidence/verify.mjs` checks the manifest, every function handler, the Rovo/MCP tool wiring, the 63 tests, the saved evidence file, the install short link and the privacy link. It prints one `ok`/`FAIL` line per check and `N passed, M failed`.

CI runs all of this on every push, and the live checks daily: [.github/workflows/ci.yml](.github/workflows/ci.yml).

## For the judges

Codegeist 2026 judging criteria, as published on the hackathon page:

| Judged on (weight) | Where to see it |
| --- | --- |
| **Technological Implementation** (20%) | [Every Atlassian feature it uses](#every-atlassian-feature-it-uses) (real functions, real files) · [Measured](#measured) (13 of 13 evidence scenarios, 63 of 63 tests, 5 of 5 tamper cases) · [Run it yourself](#run-it-yourself) |
| **Design** (20%) | Screenshots below · the live app (one bundle for the project page, issue panel and Confluence byline, light and dark) · [landing page](site/index.html) and local preview (`npm run preview`) |
| **Potential Impact** (20%) | [The problem](#the-problem) · regulated standards the clauses are extracted from · [What it means for the V&V engineer](#suspectlink) |
| **Innovation / Idea** (20%) | [What only SuspectLink does](#what-only-suspectlink-does): hash-exact SUSPECT propagation, rules in the engine across UI, Rovo and MCP, tamper-evident ledger, baseline promotion |
| **Presentation** (20%) | [Demo video](https://www.youtube.com/watch?v=LtMX41Fd16o) (2:44, 4K, voice-over, captions) · [docs/DEMO_SCRIPT.md](docs/DEMO_SCRIPT.md) |

## Status

| | |
| --- | --- |
| ✅ App registered and deployed to production | app `1fba890f-7d17-4999-bfc7-32ad9fe5e271`, version 2.2.0, Forge runtime `nodejs24.x` |
| ✅ Installed in Jira and Confluence on a real Atlassian Cloud site | `one-atlas-x5u9m.atlassian.net`, sharing link live ([is.gd/dEtK8V](https://is.gd/dEtK8V)) |
| ✅ Real Confluence spec page read, hashed and re-read after an editor save | 3 of 3 requirements; REQ-101 `36e2dcfd17… ≠ 5a913c553f…` → DRIFTED, blast radius listed |
| ✅ Real Jira issues traced | 5 traced issues, 6 links synced from the live project |
| ✅ CI green | build + live checks ([workflow](https://github.com/mrnetwork0001/SuspectLink/actions/workflows/ci.yml)) |
| ✅ Demo video rendered | 2:44, 3840×2160, 30 fps, −14 LUFS ([video/](video)) |
| ⏳ Marketplace listing | not submitted |

## Traction

No external users yet. The app is installed on one Atlassian Cloud site (our demo site) and has run the Confluence edit → DRIFTED → SUSPECT → REFUSED loop on real pages and issues there. We report no other numbers because we have none.

## The problem

- Regulated software (IEC 62304 medical devices, ISO 26262 vehicles, 21 CFR Part 11 / 820.30 records, SOC 2 change management) must show that every requirement is implemented and verified.
- Traceability matrices go stale silently: an edit in Confluence does not change the workflow status of the Jira work that was verified against the old text.
- Existing "suspect link" tooling lives in separate requirements-management products, outside where teams write specs (Confluence) and do the work (Jira), and outside the AI agents that now edit code.

SuspectLink's answer: fingerprint each requirement, record the hash each story and test was verified against, and make every surface (UI, Rovo, MCP) answer from the same deterministic engine.

## What it does

| A person does | SuspectLink does |
| --- | --- |
| Writes `REQ-101: …` rows in a Confluence spec page and links the page | Parses storage format, hashes every requirement (SHA-256 after whitespace normalisation), extracts IEC / ISO / 21 CFR / SOC2 clauses |
| Labels a Jira story `REQ-101`, marks tests with a Test type or `verification-test`, links them | Traces requirement → story → test, records the verified hash per item |
| Publishes an edit to the spec page | Page event (plus hourly re-check) re-hashes, marks DRIFTED / SUSPECT, comments on and labels the affected Jira issues, refuses the gate |
| Opens the Jira issue | Issue panel shows BLOCKED, the before/after diff and a re-verification form |
| Re-runs the test and types evidence, e.g. `HiL run #4821` | Validates the evidence, signs with the Atlassian account, records it in the ledger; promotes the new baseline when the last item is cleared |
| Asks Rovo "Is MED safe to release?" or lets a coding agent call the MCP tool | Same verdict, with clauses, hash prefixes, owners and remediation; `codeChangeBlocked: true` for SUSPECT items |
| Needs audit evidence | Publishes a dossier to Confluence quoting the ledger's head hash |

| Issue panel (BLOCKED) | Confluence byline | Audit ledger |
| --- | --- | --- |
| ![Issue panel](docs/images/03-issue-panel.png) | ![Byline](docs/images/04-confluence-byline.png) | ![Ledger](docs/images/06-audit-ledger.png) |

![MCP / IDE gate tab, dark theme](docs/images/05-mcp-gate-dark.png)

## What runs live

- **Forge app** `1fba890f-7d17-4999-bfc7-32ad9fe5e271`, production version **2.2.0** (deployed 22 Dec 2026), runtime `nodejs24.x`, one required product (Jira) with Confluence installed alongside.
- **Site:** `one-atlas-x5u9m.atlassian.net` (Forge demo site). Distribution: sharing with anyone, production environment ([install link](https://is.gd/dEtK8V)).
- **Verified on the live site on 22 Dec 2026:** the project page tab renders; the Confluence byline renders on the sample page; the app created the sample spec page and demo Jira issues through the real Confluence v2 and Jira v3 APIs; after a real editor save the page was re-read (v2, 3 requirements) and REQ-101 showed DRIFTED with the old baseline struck through beside the new text, and MED-500 / MED-501 SUSPECT, gate REFUSED, 50% compliance.

## What is real and what is not

| Part | State today |
| --- | --- |
| Engine, ledger, evidence rules, gate | Real code, covered by 63 tests and the 13-scenario evidence run |
| Local preview (`npm run preview`) and landing page (`site/`) | Real resolvers, triggers and engine, running against **fake** Jira/Confluence APIs and in-memory storage; the footage in the demo video comes from this preview |
| Live Atlassian site | Real install; Confluence read/edit/re-read, Jira issue sync and the project page verified as described above |
| Confluence page event trigger on the live site | Not yet confirmed on the live site: the live check used the app's **Sync now** button. The event path is covered by tests and the preview |
| Jira write-back (comments, `suspectlink-suspect` label) on the live site | Covered by tests and preview; not yet observed on the live site |
| Issue panel and Confluence byline behaviour on the live site | Byline renders; the issue panel has not been opened on the live site yet |
| Rovo agent (`rovo:agent` + `rovo:skill`) | Declared, deployed and wired to the four actions; not yet exercised in Rovo chat on the live site |
| `rovo:mcp` server | Declared and deployed; the MCP tab shows the live tool response inside the app. Connecting an external IDE client was not yet exercised on the live site |
| Teamwork Graph query | Uses the Teamwork Graph API preview; falls back to the Jira assignee recorded at last sync, and the UI says which source it used |
| Marketplace listing | Not submitted |

## Where trust sits

- **People's actions** (linking pages, syncing, clearing items) call Atlassian APIs as the signed-in user (`asUser`); clearing requires an authenticated Atlassian account.
- **Events and the hourly schedule** run as the app (`asApp`), scoped to the manifest permissions (`storage:app`, Jira read/write, Confluence page read/write, space read, Teamwork Graph read).
- **The Rovo agent and MCP tools** cannot bypass the rules: evidence quality, signer identity and "only SUSPECT items can be cleared" are enforced in [`reverifyNode`](src/engine/taintEngine.js) and [`validateEvidence`](src/engine/taintEngine.js).
- **Data** stays in Forge KVS inside the customer's site; the app sends nothing to servers we operate ([privacy policy](https://gist.github.com/mrnetwork0001/7d5422b3661f3893ac773021486c6678)).
- **The ledger is tamper-evident, not tamper-proof.** Anyone with write access to app storage could rebuild the chain; the dossier published to Confluence quotes the head hash, so a later rewrite can be shown.

## How it works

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

**Status rules** ([`evaluateGraph`](src/engine/taintEngine.js)):

| Status | Rule |
| --- | --- |
| `DRIFTED` | The requirement's current text hash ≠ its approved baseline hash (edited or deleted on the page). |
| `SUSPECT` | A story or test's recorded verification hash for an upstream requirement ≠ that requirement's current hash. Also catches a spec reverted after work was re-verified against the changed text. |
| `UNVERIFIED` | No verification test is reachable from the requirement. |
| `ORPHANED` | A story or test is not traced to any requirement (warning only). |
| `RETIRED` | The requirement was removed from the spec and the removal has been approved. |

**The release gate is REFUSED** if any item is DRIFTED or SUSPECT, a HIGH or CRITICAL requirement is UNVERIFIED, or the audit ledger hash chain does not verify.

## Business model and path to production

No revenue yet and nothing to buy. The intended path is an Atlassian Marketplace listing with a per-site subscription (priced by user tier, the standard Forge model), starting with regulated medical-device and automotive teams that already pay for requirements-management tools. Before a paid launch we would add: role checks on who may sign (V&V role), re-authentication before signing, larger-project storage beyond one KVS value per project, and a 21 CFR Part 11 validation pack. The Marketplace listing has not been submitted.

## Run it yourself

Requirements: Node.js 24 (≥ 24.22.1) for the Forge CLI, an Atlassian developer site with Jira and Confluence, and Rovo enabled for the agent and MCP features.

```bash
npm install && npm --prefix static/war-room install
npm run verify                 # manifest schema check + 63 tests + UI build
npm run forge -- login
npm run forge -- register      # writes your app id into manifest.yml
npm run deploy                 # verify, then forge deploy
npm run forge -- install --site <your-site>.atlassian.net --product jira
npm run forge -- install --site <your-site>.atlassian.net --product confluence
```

> If Foundry's `forge` is also on your `PATH`, always use `npm run forge -- …` so the Atlassian CLI is the one that runs.

### Try it in two minutes on a fresh site

1. Open **Jira → your project → the "SuspectLink Traceability" tab**. You start on demo data. Click `REQ-101`, then **Simulate a spec edit** to see the cascade.
2. **Sources → Create a sample spec page in Confluence**, then **Create demo stories & tests**. Both are now real Atlassian content, traced.
3. Open the sample page in Confluence, change `120 mL/hr` to `150 mL/hr`, and publish. Within moments the two linked Jira issues are SUSPECT, commented and labelled.
4. Open one of them: the **Drift Guard** panel says BLOCKED. Record evidence such as `HiL run #4821` there, or ask the **SuspectLink Compliance Auditor** in Rovo: *"Is this project safe to release?"*

### Local preview (no Atlassian site needed)

```bash
npm run preview                # landing page: http://localhost:4173  ·  app: http://localhost:4173/demo
```

The root URL serves the product landing page ([site/index.html](site/index.html)); its **Launch app** button opens the live preview at `/demo`. The preview runs the real resolvers, triggers and engine against in-memory storage and fake Jira and Confluence APIs. A collapsible sidebar switches between the project page, issue panel, byline and evidence tabs, simulates Confluence spec edits (firing the real page-update trigger), shows the comments SuspectLink posts to Jira, and keeps a live release-gate card in view.

For coding agents, add this rule to `CLAUDE.md` or `.cursorrules`:

```
Before changing code for a Jira issue, call the SuspectLink check-compliance-impact tool
with the issue key. If codeChangeBlocked is true, stop, show the verdict and remediation
to the user, and do not edit code until the item has been re-verified.
```

## Repository layout

```
manifest.yml                      Forge manifest: 9 module types, 8 functions, app id
src/engine/taintEngine.js         pure engine: parse, hash, evaluate, snapshots, re-verify, ledger
src/services/                     confluence.js, jira.js, teamworkGraph.js, dossier.js, compliance.js, storage.js, atlassian.js
src/index.js                      Custom UI resolvers (15 resolvers)
src/actions.js                    Rovo / MCP actions (4 tools)
src/triggers.js                   Confluence and Jira event triggers, hourly re-check
static/war-room/                  React + Vite Custom UI, one bundle for three surfaces
skills/suspectlink-taint-auditor/ rovo:skill playbook
tests/                            63 tests in 8 files + tests/helpers/fakeAtlassian.js
scripts/validate-manifest.js      offline manifest schema + cross-reference check
scripts/preview-server.js         local preview (real code, fake Atlassian APIs)
scripts/evidence/stats.mjs        evidence run behind the Measured table
scripts/evidence/verify.mjs       keyless checks (manifest, tests, evidence, public links)
docs/evidence/stats.json          saved output of the evidence run (22 Dec 2026, 13:25 UTC)
docs/images/                      screenshots
site/                             landing page and preview app shell (not part of the Forge app)
video/                            Remotion source for the demo film (script.json, src/); renders stay local
.github/workflows/ci.yml          build/test job + daily live checks
```

## Docs

- [docs/SUBMISSION.md](docs/SUBMISSION.md): Devpost text, sharing link, checklist
- [docs/DEMO_SCRIPT.md](docs/DEMO_SCRIPT.md): demo video script
- [docs/evidence/stats.json](docs/evidence/stats.json): raw evidence output
- [skills/suspectlink-taint-auditor/SKILL.md](skills/suspectlink-taint-auditor/SKILL.md): the Rovo skill playbook

## Limitations and honest notes

- **The ledger is tamper-evident, not tamper-proof.** Anyone with write access to app storage could rebuild the whole chain; the dossier quotes the head hash so a published dossier can prove a rewrite.
- **Signatures are attributable, not a validated 21 CFR Part 11 e-signature system.** A record carries the signer's account, time, meaning and evidence, but there is no re-authentication step and no validation package.
- **Requirements are recognised by convention** (ID first). Free-form prose without IDs is not tracked.
- **Jira tracing uses labels and issue links.** A project with more than 500 labelled issues is traced only in part (search is capped at 5 pages of 100).
- **One project's graph is one KVS value** (240 KiB limit). Saving refuses with a clear error rather than truncating.
- **The Teamwork Graph query uses the Teamwork Graph API preview**; when it is unavailable the personal queue falls back to the Jira assignee.
