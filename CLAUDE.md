# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project overview

AutoQuote Pro is a **training-only** auto-insurance quoting simulator. The disclaimer "TRAINING & SIMULATION ONLY — Not a real insurance product" is load-bearing — the UI surfaces it in multiple places and the PDF export prints it. Don't remove those warnings.

## Architecture

### Two tiers, deployed as one Azure Static Web App

1. **Static SPA** at the repo root (`index.html`, `css/`, `js/`) — vanilla JS, no framework, no build step. Plain `<script>` tags load `js/api.js` then `js/app.js`.
2. **Azure Functions API** in `api/` (Node, v4 programming model) — three HTTP routes that read/write a single `Quotes` table in **Azure SQL Database**. Auto-discovered by SWA at deploy time; mounted at `/api/*` in production.

### Roles & navigation

Two hardcoded roles in `js/app.js` `USERS` array:
- `courtier` — uses the **Wizard** (5-step quote flow) and **MyQuotes** view
- `backoffice` — uses **BODashboard**, **BOQuotes** table, and the review **Modal**

`Router.go(page)` is the entire SPA router — it toggles `.active` on `.page` divs and calls the appropriate `render()` method. There is no history API integration; the browser URL never changes.

Auth (`Auth.login`) checks the in-memory `USERS` array and stashes the user in `sessionStorage`. **Plaintext passwords, no hashing, no real auth** — fine for training, must be replaced before any non-training use.

### `js/api.js` — the misleadingly-named pricing engine

`API` is an IIFE that bundles four unrelated concerns:
- **NHTSA VPIC** calls — VIN decode, makes, models (US gov, no key)
- **Nominatim OSM** — address autocomplete (no key, requires `User-Agent` header)
- **Local pricing engine** — `generateQuote()` is 100% client-side JavaScript despite the README claiming "AI-powered quote generation". A factor-based actuarial model (`stateFactor`, `vehicleAgeFactor`, etc.) computes three coverage tiers. No Claude API call happens. The README is stale on this point.
- **jsPDF generation** — `generatePDF()` builds an A4-landscape PDF entirely client-side using jsPDF loaded from CDN.

### `js/app.js` — Store is network-backed

The `Store` object (~lines 14-55) is **async** — every method returns a Promise and calls `/api/quotes` via `fetch`. Originally it was synchronous `localStorage`; the migration to Azure SQL is recent. Consequences:

- **Every caller of `Store.*` must `await` it.** This propagates `async` through `Wizard.selectPlan`, `MyQuotes.render`, `BODashboard.render`, `BOQuotes.render`, `BOQuotes.exportCSV`, `Modal.open`, `Modal.save`, `downloadPDF`.
- Router calls render methods fire-and-forget (no `await`) — acceptable since the page is already visible by then.
- `Store.clearAll()` was deliberately removed. A "wipe entire database from browser" button is dangerous once data is shared. The corresponding button in [index.html](index.html) is hidden via JS in the init block.
- `API_BASE` auto-switches: `http://localhost:7071/api` when running raw `http-server`, `/api` when running under SWA CLI (port 4280) or in production.

### API layer (`api/src/functions/`)

Three Azure Functions v4 modules using `@azure/functions` and `mssql`:

| File | Route | Replaces |
|---|---|---|
| `quotesList.js` | `GET /api/quotes[?username=X]` | `Store.getQuotes` / `getMyQuotes` |
| `quotesSave.js` | `POST /api/quotes` | `Store.saveQuote` (uses SQL `MERGE` — same endpoint inserts AND updates) |
| `quotesDelete.js` | `DELETE /api/quotes/{id}` | `Store.deleteQuote` |

Each function reads `process.env.SQL_CONNECTION_STRING` and uses parameterized queries (`r.input(...).query(...)`). Auth level is `anonymous` — anyone who can reach the endpoint can read/write. **Before non-training use**, add SWA EasyAuth or a check on `x-ms-client-principal` headers.

### Data shape

The full `formData` blob (vehicle, driver, address, coverage, history — all wizard answers, plus `_quote`, `_selectedPlan`, `_adjustedPlan`) is serialized as JSON into the `PayloadJson` NVARCHAR(MAX) column. Promoted columns (`Id`, `SubmittedBy`, `Status`, etc.) exist only for indexed lookup. The `quotesList` handler re-hydrates rows by parsing `PayloadJson` and overlaying the promoted columns.

## Local development

### Frontend only (no DB writes)
```powershell
npx http-server . -p 8080
# Open http://localhost:8080 — Wizard works, but anything calling Store will fail
```

### Full stack (recommended)
Two terminals:
```powershell
# Terminal 1 — API
cd api
func start            # Functions on :7071

# Terminal 2 — SWA emulator (proxies /api/* → :7071)
swa start . --api-devserver-url http://localhost:7071
# Open http://localhost:4280
```

`swa start` mimics production routing, so `/api/quotes` works without CORS workarounds.

### Required env: `api/local.settings.json`
Holds `SQL_CONNECTION_STRING` for local dev. **Gitignored** via root `.gitignore` line `api/local.settings.json`. Never commit it. The repeated `azure.functions.webjobs.storage: Unhealthy` health-check warning at `func start` is benign (unused for HTTP-only functions).

### Windows quirks
- Use `curl.exe` not `curl` when testing endpoints — bare `curl` is an alias for `Invoke-WebRequest` and produces misleading output.
- For POST testing, prefer `Invoke-RestMethod` with a hashtable `| ConvertTo-Json` — avoids backslash-escape hell.
- Functions v4 officially supports Node 18/20/22; the project has been tested working on Node 24 locally though the deployed SWA runtime pins to a supported version regardless.

## Deployment

Push to `main` triggers `azure-pipelines.yml`:
1. **Validate** stage — checks required files exist, greps for hardcoded `sk-ant-` keys (security).
2. **Deploy Production** stage — `AzureStaticWebApp@0` task uploads everything, including `api/` (the pipeline's `apiLocation: 'api'` triggers Functions packaging).

### Secrets to configure once
- **Azure DevOps pipeline variable**: `AZURE_STATIC_WEB_APPS_API_TOKEN` (secret) — SWA deployment token from the portal.
- **SWA Configuration** (portal → Static Web App → Configuration): `SQL_CONNECTION_STRING` — full ADO.NET connection string with embedded password. This is injected as `process.env` for the Functions.

PR builds deploy to a preview slot (`DeployStaging` stage).

## Security model — what's intentional vs broken

**Intentional (training app):**
- Plaintext password list in `USERS`
- CSP in `staticwebapp.config.json` allows external domains for NHTSA, Nominatim, Anthropic, jsDelivr, cdnjs — if you add a new external endpoint, update `connect-src` / `script-src` accordingly.
- The training disclaimer is mandatory UX.

**Broken until fixed (do NOT call this production-ready):**
- API endpoints are `anonymous` — no auth check server-side.
- No rate limiting.
- No CSRF protection on `POST /api/quotes`.

## When changing the wizard flow

The `STEPS` array in `Wizard` (in `js/app.js`) is the source of truth for the 5-step flow. Each step is an array of question objects. Question `type` values (`choice`, `multi_choice`, `select`, `address`, `personal_form`, `vin_or_manual`) each have a matching `buildXxxInto(div, q)` renderer below — add a new type by adding both. Progress tracking (`answeredQ()`, `totalQ()`) reads from the STEPS array automatically.

The pricing engine in `api.js` reads many `formData` fields directly by name (`f.state`, `f.dob`, `f.accidents`, etc.). If you rename a wizard field, search `api.js` for that name and update `generateQuote()`, otherwise the pricing factor silently defaults to 1.0.
