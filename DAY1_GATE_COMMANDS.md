# Codegeist 2026 — Day-1 Go/No-Go Gate Commands (15 Minutes, $0.00)

> **Goal:** Verify all 3 mandatory Day-1 Gate criteria before spending extra sprint hours:
> - **(A) Zero-Card Gate:** Create Developer Space, `forge register`, `forge deploy`, and enable **Distribution → Sharing** without attaching a credit card (officially permitted under Atlassian *Developer Space Billing Scenario 1* as long as usage stays inside Free Tier).
> - **(B) `rovo:mcp` + `rovo:skill` Deploy Gate:** Validate `manifest.yml` (`forge lint` + `forge deploy` + `forge install --product jira`).
> - **(C) RFC-134 External MCP Admin Toggle Gate:** Enable external MCP exposure in Atlassian Administration and confirm tools appear in your IDE MCP client (Cursor / Claude Code / VS Code).

---

## Step 1 — Prerequisites (2 min)

1. Create or log into your free Atlassian Developer account + Free Cloud Developer Site:
   - https://developer.atlassian.com/console/myapps/
   - Create a free Jira Cloud Developer Site if you don't have one yet (no credit card required).
2. Generate an Atlassian API Token for Forge CLI login:
   - https://id.atlassian.com/manage-profile/security/api-tokens → **Create API token**.
3. Install dependencies locally (and optionally install `@forge/cli` globally):

```powershell
cd "C:\Users\Tien\.gemini\antigravity\brain\6a628a2a-8829-48eb-98f9-9be9757d0dce\scratch\codegeist-mvp"

# Verify local unit tests + TypeScript before touching Forge
npm install
npm run typecheck
npm test

# Install Forge CLI globally (v16.0.0+, free)
npm install -g @forge/cli
forge --version
```

---

## Step 2 — Log In, Register & Validate Manifest (3 min)

```powershell
# 1. Authenticate Forge CLI (enter your Atlassian email + API token)
forge login

# 2. Register this app into your Developer Space (replaces placeholder app.id in manifest.yml!)
forge register "ShipGuard Context"

# 3. Run Forge's official manifest & code linter (checks app.rovo, rovo:mcp, rovo:skill, scopes)
forge lint
```

> **Zero-Card Checkpoint (A):** During Developer Space creation, if the Developer Console prompts about billing/payment method, verify you can **skip/defer** adding a card (per Atlassian's *Scenario 1: Free Threshold*, no payment method is enforced while monthly usage stays at `$0.00`). If the UI **hard-blocks** `forge register` or `forge deploy` without a card, **STOP & KILL `prj-02` immediately** per `MVP_ARCHITECTURE.md`.

---

## Step 3 — Deploy & Install on Your Free Jira Developer Site (5 min)

```powershell
# 1. Deploy to development environment (0 USD Free Tier)
forge deploy -e development

# 2. Install onto your free Jira Cloud Developer Site
forge install -e development --product jira --site <your-dev-site>.atlassian.net
```

Verify in Jira Cloud:
1. Open any Jira issue on `https://<your-dev-site>.atlassian.net`.
2. Click **Apps → ShipGuard Readiness & Context** to open the `jira:issuePanel`.
3. Verify the deterministic **Ship-Readiness Score (0–100)**, **Checklist**, and **Record PASS / WARN / FAIL** buttons work cleanly with zero console errors!

---

## Step 4 — Enable RFC-134 External MCP Toggle (CRITICAL for Judges!) (3 min)

By default, Atlassian disables external IDE access to Forge `rovo:mcp` tools (RFC-134). Enable it in 3 clicks:
1. Go to **Atlassian Administration** (`https://admin.atlassian.com/`).
2. Navigate to **Apps → Sites → `[Your Dev Site]` → Connected apps → `ShipGuard Context`**.
3. Toggle **ON**: **"Expose tools to MCP-compatible apps"** (and ensure your user is allowed).

Test from Cursor / Claude Code / VS Code Copilot:
- Connect to Atlassian Remote MCP Server (`https://mcp.atlassian.com/v2/mcp` — or the exact Forge MCP URL shown in the Connected Apps settings panel) via OAuth 2.1.
- Prompt your IDE agent:
  ```text
  Use ShipGuard Context MCP: call get-issue-context-bundle for PROJ-1, review the readiness score and blockers, then call record-preflight-verification for PROJ-1 with status PASS and a short summary.
  ```
- Refresh the Jira Issue Panel and confirm the IDE verification record appears immediately!

---

## Step 5 — Verify Distribution Share Link (For Codegeist Judges) (2 min)

```powershell
# Deploy to production environment before enabling Sharing
forge deploy -e production
```
Then open **Developer Console → ShipGuard Context → Distribution → Edit → Enable Sharing** and copy the **Installation Link** for your Devpost submission!

### Kill Rule Reminder
If ANY of (A) Zero-Card deploy/share, (B) `rovo:mcp` deploy, or (C) External MCP toggle fails hard after 2 hours, stop `prj-02` and reallocate 100% of sprint hours to direct cash tracks!
