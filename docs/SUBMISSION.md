# Devpost submission text

Copy each section into the matching Devpost field. Category: **Apps for Specialized Industries**.
Bonus prizes this entry qualifies for: **Best Agents (rovo:agent)**, **Best app with Atlassian MCP (rovo:mcp)**,
**Best app with Teamwork Graph integration**. A submission can win at most one bonus prize, so pick the one to emphasise
in the video. Rovo + MCP is the strongest.

---

## Tagline

Edit a spec in Confluence, and SuspectLink tells every Jira story, test and coding agent that their "Done" no longer counts.

## Inspiration

In regulated software (infusion pumps, braking controllers, payment systems), every requirement must be traced to the work
that implements it and to the test that proves it. The traceability matrix is usually correct on the day it is approved.
Then someone tightens a requirement in Confluence: 120 mL/hr becomes 150 mL/hr. The firmware story stays *Done*. The bench
test stays *Passed*. Nothing in Jira changes colour. The gap surfaces months later, in an audit finding or a halted release.

Requirements-management tools solve this with "suspect links", but they sit outside the place where teams actually write
specs (Confluence) and do the work (Jira). We wanted suspect links natively in both, enforced at every surface where a
person or an AI agent decides to ship.

## What it does

- **Fingerprints requirements in real Confluence pages.** Each `REQ-101: …` line or table row is hashed with SHA-256.
  Re-formatting is ignored; any change to words or numbers is not.
- **Traces Jira work by plain conventions.** A label `REQ-101` on a story, a test type or the `verification-test` label,
  and an issue link from a story to its test.
- **Detects changes the moment a page is published** (Confluence page events, plus an hourly re-check because events can be
  late). It marks exactly the stories and tests verified against the old text as **SUSPECT**, leaves unrelated branches
  alone, and catches the subtle case of a spec being *reverted* after work was re-verified against the change.
- **Tells people where they work.** SUSPECT Jira issues get a comment with the old and new requirement text and a
  `suspectlink-suspect` label. The issue panel says **BLOCKED**. The Confluence byline shows each requirement's status
  on the spec itself.
- **Refuses the release** while anything is SUSPECT, a requirement has changed, a high-severity requirement has no test, or
  the audit trail has been tampered with.
- **Makes re-verification accountable.** Clearing an item requires a signed-in Atlassian account and evidence an auditor
  can look up (a run ID, build, URL or issue key). Vague evidence is rejected. When everything downstream is re-verified,
  the new requirement text becomes the approved baseline automatically.
- **Keeps a hash-chained audit ledger** and publishes an audit dossier to Confluence that quotes the ledger's head hash, so a
  later rewrite of history is detectable.
- **Rovo agent and MCP server.** The *SuspectLink Compliance Auditor* answers "Is this project safe to release?" with
  clauses, hash prefixes, before/after text and owners. The same four tools are exposed through `rovo:mcp`, so Cursor or
  Claude Code can be told: *call check-compliance-impact before editing code for an issue, and stop if it is blocked.*
- **Teamwork Graph.** Each engineer sees *their* re-verification queue: their assigned work from the Teamwork Graph,
  intersected with the SUSPECT items.

## How we built it

- **Forge, one cross-product app** (`compatibility` for Jira and Confluence): a Jira project page, a Jira issue panel, a
  Confluence byline item, Confluence and Jira product-event triggers, an hourly scheduled trigger, a Rovo agent, a
  `rovo:skill`, a `rovo:mcp` server, four actions, and Forge KVS storage.
- **A pure, deterministic taint engine** (no I/O, no clocks) that evaluates the graph with breadth-first propagation from
  every requirement, so the UI, Rovo and MCP always agree. Business rules such as signer identity, evidence quality and "no
  signing away coverage gaps" live in the engine, not in the UI.
- **Confluence storage-format parsing** for paragraphs, lists and tables, HTML entity decoding, ignoring code macros, and
  extracting IEC, ISO, 21 CFR and SOC2 clauses.
- **Jira REST v3** (`/search/jql` with token pagination, comments in ADF, label updates, issue creation and links) and the
  **Confluence v2 API**. Calls run `asUser` when a person acts and `asApp` only for events and the schedule.
- **React Custom UI**: one bundle for three surfaces, SVG connectors measured from the rendered layout, following the
  host's light or dark theme.
- **62 tests** with `node:test`, including an end-to-end run of the whole loop against an in-memory fake of the Jira and
  Confluence endpoints, plus a local preview server that runs the real resolvers on the same fakes.

## Challenges we ran into

- **Making "SUSPECT" precise.** A naive "requirement changed → everything below is red" floods teams. We record, per item,
  the exact hash each item was verified against. That makes unrelated branches stay green, re-verification move one item at
  a time, and reverts behave correctly.
- **Events you cannot fully trust.** Confluence page events can arrive late or out of order, and some edits never emit one.
  The hourly re-check, plus idempotent snapshot application, means a missed event delays detection instead of losing it.
- **Avoiding a loop with ourselves.** Adding the `suspectlink-suspect` label fires a Jira update event. The Jira trigger
  ignores changes that only toggle our own label.
- **Honesty about cryptography.** A hash chain stored by the app is tamper-*evident*, not tamper-proof. We publish the head
  hash in the dossier so the evidence lives outside the app's storage, and we say so in the docs.

## Accomplishments that we're proud of

- The full loop works on real Atlassian content: edit a Confluence page → Jira issues commented and labelled → issue panel
  blocked → Rovo and MCP refuse → signed re-verification → baseline promoted → ledger intact.
- One rules engine behind every surface, with the important refusals enforced in code and covered by tests.
- A judge can try it on a fresh site in two minutes: one click creates a sample spec page, one more creates traced Jira
  stories and tests.

## What we learned

Regulated teams do not need another dashboard. They need the systems they already use to stop treating "Done" as permanent.
Putting the check at every decision point (the issue, the spec page, the chat, the IDE) matters more than any single view.

## What's next for SuspectLink

- Requirement-level diff granularity inside long table cells, and support for Confluence page properties as requirements.
- Jira Automation actions ("when an issue becomes SUSPECT, transition it back to In Review").
- Re-authentication before signing, and an exportable validation pack for teams that need 21 CFR Part 11 e-signatures.
- Cross-project requirement graphs for platform requirements shared by several products.
- Marketplace listing.

## Built with

atlassian-forge, jira, confluence, rovo, rovo-agents, mcp, teamwork-graph, forge-kvs, react, vite, javascript, node.js, sha-256

---

## Before you submit (checklist)

- [ ] Confirm the exact submission requirements on the Devpost rules page (video length, repository access accounts,
      installation link). They could not be fetched automatically while preparing these docs.
- [ ] `npm run verify` passes, and `npm run lint` passes on Node.js 24 (≥ 24.22.1).
- [ ] `forge register`, `npm run deploy`, and install on your site for **both** Jira and Confluence.
- [ ] `forge deploy -e production` and share the production installation link if Devpost asks for one.
- [ ] Walk through the "Try it in two minutes" steps in the README on the real site and record the video
      ([DEMO_SCRIPT.md](DEMO_SCRIPT.md)).
- [ ] Repository access granted to the accounts the rules name.
- [ ] Screenshots from `docs/images` (or fresh ones from your site) uploaded to the gallery.
