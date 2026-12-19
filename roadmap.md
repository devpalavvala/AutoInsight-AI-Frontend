# AutoInsight AI

- [x] Explain where to find the Render backend URL.
- [ ] Create the workspace and all requested page interfaces.
- [ ] Verify navigation, upload selection and theme controls in the browser.
- [ ] Connect live analytics and operations — waiting for existing FastAPI base URL and OpenAPI schema.
- [ ] Integrate existing authentication, token refresh and route protection — waiting for backend schema; user confirmed existing-backend profiles.
- [x] Module 29 dataset management ported from supplied zip into this app (`/datasets` list+upload, `/datasets/$datasetId` details/preview/profile/EDA via `src/lib/api/datasets.ts` on the shared authenticated client).
- [x] Module 35 RAG assistant built against verified `rag/index|status|search|DELETE` contract (form fields question+top_k; evidence-only chat, answer generation pending Module 36 n8n integration via `src/lib/api/assistant.ts` abstraction).
- [x] AI Analyst chatbot at `/analyst` (verified `chat/ask|sessions|history|DELETE` contract; session_id reuse, history pagination via before_id/next_before_id, saved-conversation sidebar, sanitized markdown).
- [ ] Module 36 n8n AI agent integration — pending secured backend-to-n8n configuration; do not embed webhook URLs/credentials in frontend.
- [x] Module 34 report center built against verified `GET .../report|reports|reports/{id}` contract (report_format pdf/excel/html, optional model_id; blob downloads with Content-Disposition filename; PDF/HTML sandboxed preview).
- [x] Connect authenticated report generation/downloads.
- [ ] Connect external n8n workflows — user requested configuration later.
- [ ] Module 30 analysis workspace built (OpenAPI-driven, no invented endpoints) — needs live verification against the FastAPI `/openapi.json` once the Render URL is supplied.
- [ ] Module 31 visualization studio built against the four documented `/api/v1/analysis/datasets/{id}/*` endpoints — needs live verification once the Render URL is supplied.
- [ ] Module 32 AutoML studio built (schema-discovered train/predict/models ops) — note: `GET /api/v1/analysis/models` was NOT present in the inspected schema; saved-models tab will report it honestly if still absent.
- [x] Module 33 forecasting studio built against verified `GET .../forecast` contract (target_column, date_column, periods, frequency, aggregation, seasonal_period).
