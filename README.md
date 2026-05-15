# AutoQuote Pro — Auto Insurance Training Platform

> **⚠ TRAINING & SIMULATION ONLY** — Not a real insurance product. Data entered is fictitious.

A multi-step auto insurance quoting simulator powered entirely by **free public APIs**. Designed for training, demos, and educational use.

---

## 🌟 Features

| Feature | Technology | Cost |
|---|---|---|
| Vehicle VIN decode | NHTSA API | **Free** |
| Make/Model lookup (US) | NHTSA VPIC API | **Free** |
| Address autocomplete | OpenStreetMap Nominatim | **Free** |
| AI-powered quote generation | Anthropic Claude API | **Free credits** |
| PDF quote export | jsPDF (client-side) | **Free / MIT** |
| Hosting | Azure Static Web Apps | **Free tier** |
| CI/CD | Azure DevOps Pipelines | **Free** |
| Database | Browser localStorage | **Free / No server** |

---

## 🏗️ Project Structure

```
autoquote-pro/
├── index.html                  # Main SPA shell
├── css/
│   └── style.css               # All styles
├── js/
│   ├── api.js                  # NHTSA + Nominatim + Claude + jsPDF
│   └── app.js                  # Wizard, Dashboard, Settings logic
├── azure-pipelines.yml         # Azure DevOps CI/CD pipeline
├── staticwebapp.config.json    # Azure Static Web Apps config
├── .gitignore
└── README.md
```

---

## 🚀 Deploy to Azure (Free)

### Step 1 — Azure Static Web Apps (free tier)

1. Go to [portal.azure.com](https://portal.azure.com)
2. Search → **Static Web Apps** → **Create**
3. Subscription: your subscription
4. Resource group: create new → `rg-autoquote-training`
5. Name: `autoquote-pro`
6. **Plan type: Free**
7. Region: closest to you
8. Source: **Other** (we'll use Azure DevOps)
9. Click **Review + Create** → **Create**
10. After creation → **Manage deployment token** → copy the token

### Step 2 — Azure DevOps Pipeline

1. Go to your Azure DevOps organization
2. Create a new project (or use existing)
3. **Repos** → Import this repository (or push manually)
4. **Pipelines** → **New Pipeline**
5. Select **Azure Repos Git** → your repo
6. Select **Existing Azure Pipelines YAML file**
7. Path: `/azure-pipelines.yml`
8. **Save** (don't run yet)

### Step 3 — Add Secret Variable

1. In your pipeline → **Edit** → **Variables**
2. Add variable:
   - Name: `AZURE_STATIC_WEB_APPS_API_TOKEN`
   - Value: *(paste the token from Step 1)*
   - ✅ Keep this value secret
3. **Save**

### Step 4 — Run the pipeline

1. Push any change to `main` branch, OR
2. Manually: **Run pipeline** → **Run**
3. Pipeline runs in ~1-2 minutes
4. Your app is live at: `https://<random-name>.azurestaticapps.net`

---

## 🔑 API Keys & Free Tiers

### Anthropic Claude API (for AI quotes)

1. Go to [console.anthropic.com](https://console.anthropic.com)
2. Sign up (free) → **API Keys** → **Create Key**
3. Copy your key (`sk-ant-api03-…`)
4. In the deployed app → **Settings** → paste your key
5. Key is stored in browser localStorage only, never transmitted to your server

**Free usage:** New accounts receive free credits sufficient for hundreds of training quotes.

### NHTSA & Nominatim

No registration required. Completely free US government and open-source APIs.

---

## 🔄 Local Development

No build tools needed. Just open `index.html` in a browser:

```bash
# Option 1: Python simple server
python3 -m http.server 8080
# Then open http://localhost:8080

# Option 2: Node http-server
npx http-server . -p 8080

# Option 3: VS Code Live Server extension
# Right-click index.html → Open with Live Server
```

---

## 📊 Data Flow

```
User Input
    │
    ▼
NHTSA API ──── Vehicle data (VIN / Make / Model)
    │
Nominatim ──── Address geocoding
    │
    ▼
Form Data (browser memory)
    │
Claude API ──── AI-generated quote
    │
    ▼
localStorage ── Persisted for dashboard
    │
jsPDF ──────── PDF export (client-side)
```

**Zero server-side data storage.** All data lives in the user's browser.

---

## ⚠️ Disclaimer

This application is for **training and educational purposes only**.

- All quotes generated are simulated by an AI model
- Prices do not reflect real insurance rates
- No real policy is created or bound
- Not affiliated with any insurance company or regulator
- NHTSA vehicle data is public US government data

---

## 📝 License

MIT License — Free for training and educational use.
