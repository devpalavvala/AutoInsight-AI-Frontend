# AutoInsight AI

Automated Data Analysis & Intelligence Platform — a React + TanStack Start
frontend for the existing FastAPI analytics backend.

## Features

- Dataset management (upload, preview, profile, EDA)
- Automated data analysis workspace
- Visualization studio, pattern intelligence, forecasting
- AutoML studio (training, evaluation, explainability, predictions)
- Report center (PDF/Excel/HTML generation and downloads)
- AI Insights workspace (AI Analyst chat, RAG evidence, query engine)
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

## AI Insights workspace

`/insights` combines the former AI Assistant and AI Analyst experiences into
one page with three modes (the old `/assistant` and `/analyst` routes
redirect here):

- **AI Analyst** — persistent conversational chat via
  `POST /api/v1/chat/datasets/{id}/ask` (JSON body). Sessions, history and
  deletion are managed through the `/chat/datasets/{id}/sessions*` endpoints.
  This is the mode for narrative answers and follow-up questions; it reaches
  the backend's n8n workflow server-side — the frontend never calls n8n.
- **Dataset evidence** — retrieval-only Q&A via
  `POST /api/v1/analysis/datasets/{id}/rag/search` (form fields `question`,
  `top_k`). Renders evidence passages honestly; answer generation stays
  pending until the backend exposes a generation endpoint.
- **Query engine** — deterministic analytics via
  `POST /api/v1/analysis/datasets/{id}/query` (form fields `question`,
  `top_k` — never JSON). Use it for counts, column lists, missing values,
  duplicates, unique values, aggregations, correlations and group-bys. The
  backend detects intent itself; questions it does not recognize fall back to
  RAG internally and the UI labels the result "RAG fallback". A 400 means the
  question is unsupported or invalid (e.g. filtered queries).

The dataset index panel (index/reindex/status/remove) manages the backend's
Pinecone knowledge index through `/rag/*` endpoints.

## Security notes

- All API traffic is same-origin and proxied server-side (`src/server.ts`).
- Only the user's bearer token is stored client-side (localStorage).
- Provider keys (Supabase service role, Pinecone, OpenAI, n8n secrets) belong
  on the backend only — never in this repository or the browser bundle.
