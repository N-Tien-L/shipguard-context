# ShipGuard Context — Codegeist 2026

> **Build with Context. Ship with Confidence.**
>
> A 100% serverless **Atlassian Forge** app (*Runs on Atlassian* eligible) that closes the bidirectional context gap between **Jira Cloud** and **IDE AI Coding Agents** (Cursor, Claude Code, VS Code Copilot, Antigravity) using **Atlassian MCP (`rovo:mcp`)**, **`rovo:skill`**, and **Forge UI Kit 2 (`jira:issuePanel`)**.

---

## Why ShipGuard Context?

Modern AI coding agents accelerate implementation, yet suffer from an **organizational blindspot** right before shipping:
1. **Before coding:** Agents don't see unresolved `is blocked by` links, missing Acceptance Criteria, related open P0/P1 component bugs, or missing spec links in Jira.
2. **After coding:** When an agent runs local tests, typechecks, and diff reviews in the IDE, that verification proof **dies inside the developer's terminal** instead of flowing back into Jira for Tech Leads and Release Managers.

**ShipGuard Context** solves both sides with a **zero-LLM, zero-API-key deterministic risk engine** running natively inside Atlassian Forge (`$0.00` Free Tier):
- **Inside Jira (`jira:issuePanel`):** Instant **Ship-Readiness Score (0–100)**, `GO / CAUTION / BLOCKED` verdict, explainable checklist & point deductions, interactive **Record PASS / WARN / FAIL** buttons (standalone judge experience without needing an external IDE), and a 1-click **Copy IDE MCP Prompt**.
- **Inside IDE AI Agents (`rovo:mcp` + `rovo:skill`):** Three structured MCP tools plus an open-source [`SKILL.md`](./skills/shipguard-preflight/SKILL.md) workflow so coding agents pull consolidated Jira context in one call and write verified pre-flight evidence back into Jira.

---

## Quick Start for Judges & Evaluators

### 1. Install on Any Jira Cloud Site (Zero Config, Zero API Keys)
Use the official Forge Distribution Sharing Link:

- **Install ShipGuard Context (Jira):** [Install via Atlassian Developer Console](https://developer.atlassian.com/console/install/20bab281-fbaa-4da1-8efb-d32831896f9d?signature=AYABeE9ICY5jXdWOVe6%2Bg77MPhwAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBrozxAvm43n57oHJpaV5QCwAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDAvZJkHZUJXbsrNrYgIBEIA7Ibtg6qxyTPBcYv5aJLV2mBNbOAUyat8mCOvYKiEi%2B07afnOGFInoOmoH4VULfaAbTELl3JyUAks7trkAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgE1chviFR3ER1SkZVOlyuVkAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMz%2FFuyGTw3HseOR%2FFAgEQgDuAbBGBw%2FABz6J8dXlK9MJ2nVYPRlCgqqS2J5E9zdj%2FFpS%2BBxXoRhwS9nT9yx1Ns6hQF8%2F%2BD15jBFvHRwAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAbmy4vFrQO7neTVsanD0wewAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAxXWzXScGV0awOoumMCARCAOzOrL3dEhiu6hUR9krDO9TR6RTG6Ai%2FXk7k2h%2BNEd%2F%2B11rCu9%2F4EeDsTu2SSo7AGaawa6ToI29brYn0eAgAAAAAMAAAQAAAAAAAAAAAAAAAAAMEkXvcM3Pa2KCwLQGJt8e3%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADLUzI6kQF7F3AzuqSFsu5m1R2WxY%2Ftjhs2dfkvA%2BrWdKqnuAhcBjE1KXboEpydQa9J7UAntpV5e2Bxod4T4mAdEi04%3D&product=jira)

Open any Jira issue → click **Apps → ShipGuard Readiness & Context** to immediately see the live deterministic score, checklist, deductions, and interactive pre-flight verification recorder.

### 2. Enable External IDE MCP Access (3 Clicks — RFC-134)
Per Atlassian RFC-134, Forge `rovo:mcp` tools are disabled for external MCP clients by default until a Site Admin enables them:
1. Open **Atlassian Administration** (`https://admin.atlassian.com/`).
2. Go to **Apps → Sites → `[Your Site]` → Connected apps → `ShipGuard Context`**.
3. Toggle **ON**: **"Expose tools to MCP-compatible apps"**.

Then connect Cursor / Claude Code / VS Code Copilot to Atlassian Remote MCP Server (`https://mcp.atlassian.com/v2/mcp`) via OAuth 2.1, copy the prompt from the Jira Issue Panel, and run the bidirectional pre-flight loop!

---

## Architecture & Bidirectional MCP Flow

```mermaid
flowchart LR
    subgraph IDE["External IDE AI Agents (Cursor / Claude Code / VS Code)"]
        Agent["Coding Agent"]
        Skill["Open-Source SKILL.md (rovo:skill)"]
        Skill -.-> Agent
    end

    subgraph MCP["Atlassian Remote MCP Server"]
        RemoteMCP["mcp.atlassian.com (OAuth 2.1 + asUser)"]
    end

    subgraph Forge["ShipGuard Context — Atlassian Forge (100% Free Tier)"]
        RovoMCP["rovo:mcp (3 Typed Actions)"]
        UI["Forge UI Kit 2 (jira:issuePanel)"]
        Engine["Deterministic Context & Risk Engine (TS)"]
        KVS[("Forge KVS (Preflight Ledger + Snapshots)")]
        RovoMCP --> Engine
        UI --> Engine
        Engine <--> KVS
    end

    subgraph Jira["Jira Cloud REST API v3"]
        Issues["Issues, Links, Components, FixVersions"]
    end

    Agent <-->|"MCP JSON-RPC"| RemoteMCP
    RemoteMCP <-->|"Invokes Forge Actions asUser()"| RovoMCP
    Engine <-->|"api.asUser().requestJira()"| Issues
```

---

## Exposed `rovo:mcp` Tools & `rovo:skill`

| Tool Key | Verb | Purpose |
| :--- | :---: | :--- |
| `evaluate-release-readiness` | `GET` | Scores an entire Jira FixVersion or active sprint (`0–100`, `GO / CAUTION / BLOCKED`), sorts riskiest issues first, and tracks score delta via KVS snapshots. |
| `get-issue-context-bundle` | `GET` | Consolidates issue description, Acceptance Criteria check, unresolved blockers, related open component bugs, remote spec links, readiness score, and pre-flight history in **1 MCP call**. |
| `record-preflight-verification` | `CREATE` | **Bidirectional write-back:** Records structured verification (`PASS / WARN / FAIL`, engineering summary, actor, source) from the IDE back into Forge KVS and updates the Jira Issue Panel live (with optional Jira comment). |

- **Open-Source Agent Skill:** [`skills/shipguard-preflight/SKILL.md`](./skills/shipguard-preflight/SKILL.md) (also registered natively via `rovo:skill`).

---

## Deterministic Ship-Readiness Scoring (Explainable, No Black Box)

Every issue starts at **100 points** with transparent deductions:
- **`-35` pts (Automatic `BLOCKED`):** Unresolved `is blocked by` issue link.
- **`-20` pts:** `High` / `Highest` priority without a linked Spec/ADR remote link.
- **`-15` pts:** Missing or empty Acceptance Criteria (checks structured AC headers, Given/When/Then, or checklists).
- **`-15` pts:** No passing (`PASS`) pre-flight verification recorded yet (or `-35` pts + automatic `BLOCKED` if latest pre-flight is `FAIL`).
- **`-10` pts:** Unassigned issue or open P0/P1 bug sharing the same component.

**Verdict thresholds:** `GO` (score >= 80, 0 unresolved blockers, 0 failed pre-flights) · `CAUTION` (60–79) · `BLOCKED` (< 60 or any blocker / failed pre-flight).

---

## Local Development & Tests

```bash
npm install
npm run typecheck
npm test
```

All **23 unit tests** (manifest validation, deterministic scoring, Jira REST v3 client, and MCP handlers) pass with zero external dependencies.

## License

MIT — see [LICENSE](./LICENSE).
