# Demo video script (about 3 minutes)

Record on a real Atlassian site with the app installed in Jira and Confluence. Rehearse first with `npm run preview`.
Keep the browser at 1440 px wide or more so the graph shows all columns.

**Prep (not recorded):** In Jira project `MED`, open SuspectLink Traceability → Sources → *Create a sample spec page* and
*Create demo stories & tests*. Ask the Rovo agent one question once so it is warm. Have the sample spec page open in a
second tab, and a terminal with Claude Code or Cursor connected to the SuspectLink MCP server, holding the rule from the
README.

---

**0:00–0:20 · The problem** (on the Jira board, every card Done)
> "This infusion-pump project is green. Every story is Done, every test Passed. Watch what happens when someone edits one
> sentence of the spec in Confluence."

**0:20–0:45 · The edit** (Confluence tab)
- Show the SuspectLink byline: REQ-101 VERIFIED.
- Edit REQ-101: `120 mL/hr` → `150 mL/hr`. Publish.
> "Normally, nothing happens in Jira. Nothing tells the test team."

**0:45–1:20 · The cascade** (Jira, SuspectLink Traceability)
- Refresh: release gate **REFUSED**, REQ-101 **DRIFTED**, the story and the bench test **SUSPECT** with red dashed links.
  REQ-102's branch is still green.
- Click REQ-101: the before/after diff, the hash prefixes, the blast radius.
> "SuspectLink hashes every requirement. It knows exactly which work was verified against the old text, and only that work
> is flagged."

**1:20–1:45 · Where people work** (open the SUSPECT story)
- The new comment with the old and new text, the `suspectlink-suspect` label, and the Drift Guard panel saying **BLOCKED**.

**1:45–2:15 · Rovo and the IDE**
- Rovo chat with the SuspectLink Compliance Auditor: *"Is MED safe to release?"* It answers REFUSED, cites
  IEC 62304 §5.5.3, the hashes and the owners.
- Terminal: ask the coding agent to "bump the flow limit in the firmware for MED-5xx". It calls `check-compliance-impact`,
  gets `codeChangeBlocked: true`, and stops.
> "The same rules, enforced in Jira, in Rovo and in your coding agent through MCP."

**2:15–2:45 · Accountable re-verification**
- In the test's Drift Guard panel, type `looks good`: the sign button stays disabled.
- Type `HiL run #4821 at 150 mL/hr` and sign. Do the same for the story (or ask Rovo to record it).
- The gate turns **APPROVED**, REQ-101's new text is promoted, and the Jira comment says "re-verified by …".

**2:45–3:05 · Audit**
- Audit ledger tab: hash chain intact, each step signed.
- Dossier → *Publish to Confluence*. Show the page with the head hash.
> "SuspectLink: when the spec changes, Done stops counting until someone proves it again."
