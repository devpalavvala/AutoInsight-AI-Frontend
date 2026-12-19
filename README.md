# AutoInsight AI

Automated Data Analysis & Intelligence Platform — a React + TanStack Start
frontend for the existing FastAPI analytics backend.

## Features

- Dataset management (upload, preview, profile, EDA)
- Automated data analysis workspace
- Visualization studio, pattern intelligence, forecasting
- AutoML studio (training, evaluation, explainability, predictions)
- Report center (PDF/Excel/HTML generation and downloads)
- AI assistant (RAG evidence) and AI Analyst (persistent conversations)
- Light/dark theme, responsive layout

## Development

```bash
npm install
npm run dev        # http://localhost:8080
```

Copy `.env.example` to `.env` and set `BACKEND_URL` to your FastAPI backend
(e.g. `https://your-service.onrender.com`). The dev server proxies `/api/*`
and `/openapi.json` to it — the URL is never exposed to the browser.

## Build & deploy

```bash
npm run build      # produces a Nitro server bundle (Vercel preset by default)
npm run preview    # local preview
```

Set `BACKEND_URL` (and `NITRO_PRESET` if not using Vercel) in your hosting
environment — never prefix them with `VITE_`. Deploy to Vercel by connecting
the repository; the Nitro `vercel` preset emits `.vercel/output`.

## Security notes

- All API traffic is same-origin and proxied server-side (`src/server.ts`).
- Only the user's bearer token is stored client-side (localStorage).
- Provider keys (Supabase service role, Pinecone, OpenAI, n8n secrets) belong
  on the backend only — never in this repository or the browser bundle.
