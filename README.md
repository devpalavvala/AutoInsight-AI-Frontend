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

`/insights` is a single chat workspace (the old `/assistant` and `/analyst`
routes redirect here). One message area, one input, one Top-K control — each
question is routed automatically to the appropriate backend capability, and
every assistant reply carries a source badge:

- **Query engine** — deterministic analytics via
  `POST /api/v1/analysis/datasets/{id}/query` (form fields `question`,
  `top_k` — never JSON). Used for counts, column lists, missing values,
  duplicates, unique values, aggregations, correlations and group-bys. This
  is **not SQL**: no arbitrary filters, joins or expressions. If the engine
  cannot recognize a question it falls back to RAG internally and the reply
  is labelled "Query engine — RAG fallback".
- **RAG evidence** — retrieval-only via
  `POST /api/v1/analysis/datasets/{id}/rag/search` (form fields `question`,
  `top_k`). Used for explicit evidence/source/passage requests. It returns
  passages, not generated answers.
- **AI Analyst** — conversational, session-backed answers via
  `POST /api/v1/chat/datasets/{id}/ask` (JSON body) plus the
  `/chat/datasets/{id}/sessions*` history endpoints. Used for summaries,
  explanations, trends, "why" questions and follow-ups. It reaches the
  backend's n8n workflow server-side — the frontend never calls n8n.

Routing is a lightweight frontend heuristic (evidence phrasing → RAG,
measurable analytical phrasing → query engine, everything else → Analyst).
It is not a second query engine: the backend still detects intent itself.
Precise analytical phrasing gives the most reliable results; ambiguous
questions default to the Analyst. Deterministic query answers offer an
"Explain this result" action that continues in the Analyst conversation.

The sidebar shows saved AI Analyst conversations (create/select/delete,
paginated history) and the dataset index panel (index/reindex/status/remove
via `/rag/*` endpoints). Only Analyst turns are persisted server-side;
evidence and query answers are computed on demand.

## Security notes

- All API traffic is same-origin and proxied server-side (`src/server.ts`).
- Only the user's bearer token is stored client-side (localStorage).
- Provider keys (Supabase service role, Pinecone, OpenAI, n8n secrets) belong
  on the backend only — never in this repository or the browser bundle.
