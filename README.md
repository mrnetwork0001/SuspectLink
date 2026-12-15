# SuspectLink — Git Blame for FDA, ISO & SOC2 Audits

**Editing one sentence in a Confluence spec silently invalidates 14 approved Jira tests—and Jira never warns you until an auditor halts your release.**

SuspectLink is a native Atlassian Forge app for **Codegeist 2026** (*Apps for Specialized Industries*) that hashes requirement specs across the **Teamwork Graph**, propagates cryptographic `SUSPECT` taint to every downstream Jira story and verification test when a spec mutates, exposes a **Rovo Compliance Auditor Agent + reusable `rovo:skill`**, and blocks unsafe code edits directly inside Cursor / Claude Code via **`rovo:mcp`**.

## Architecture

```mermaid
flowchart LR
  C["Confluence Spec (SHA-256 Baseline)"] -->|"Mutation Detected"| E["SuspectLink Taint Engine (Forge)"]
  TWG["Atlassian Teamwork Graph (asUser GraphQL)"] --> E
  E -->|"BFS SUSPECT Cascade"| UI["Jira Project War Room & Issue Panel (Custom UI)"]
  E -->|"Action Tools + SKILL.md"| ROVO["Rovo Agent & rovo:skill"]
  E -->|"rovo:mcp Server"| IDE["Cursor / Claude Code (IDE Refusal Gate)"]
```

## Codegeist 2026 Category & Bonus Prizes
- **Main Category:** Apps for Specialized Industries (MedTech IEC 62304, Automotive ISO 26262, FinTech SOC2 / 21 CFR Part 11)
- **Bonus 1 — Rovo / Assignable Agents:** `rovo:agent` (`suspectlink-auditor-agent`), reusable `rovo:skill` (`skills/suspectlink-taint-auditor/SKILL.md`), and 3 `action` modules.
- **Bonus 2 — Atlassian MCP:** `rovo:mcp` (`suspectlink-mcp-server`) exposing `check-compliance-impact`, `get-traceability-gaps`, and `clear-suspect-link`.
- **Bonus 3 — Teamwork Graph Integration:** `api.asUser().requestTeamworkGraph(...)` with granular `read:graph:*` scopes.
- **Bonus 4 — Marketplace Ready:** Production Forge app structured for Atlassian Marketplace listing.

## Quick Verification (Zero-Mock Deterministic Tests)

```bash
npm test          # Runs 7 deterministic & adversarial tamper tests
npm run build:ui  # Builds static/war-room Custom UI bundle
npm run lint      # Runs Atlassian Forge CLI manifest lint
```

## Deploying to Your Atlassian Developer Site

```bash
npm run forge -- login
npm run forge -- register
npm run deploy
npm run forge -- install
```

> Note: Always invoke `./node_modules/.bin/forge` (via `npm run forge -- ...`) if you also have Foundry's `forge` binary installed on your system `PATH`.
