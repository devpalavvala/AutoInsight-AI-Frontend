## App architecture

- Use TanStack Start file routes with shared navigation in the root workspace shell to keep every tool independently addressable.
- Keep the existing external FastAPI backend; integrate only verified OpenAPI operations through the centralized same-origin API client (proxied server-side via BACKEND_URL), never invent endpoints or introduce replacement data/auth services.
- Treat disconnected screens as preview-only: display unavailable values and disable remote operations rather than fabricate results.
