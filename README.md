# AZAD AI COMMANDER

Control center for YouTube, SEO, social publishing and analytics workflows.

## Runtime
- Node.js 20 / Docker
- Render health check: `/health`
- Auto-deploy from GitHub `main`

## API endpoints
- `GET /health` — health check
- `GET /api/status` — module and integration readiness
- `GET /api/modules` — available modules
- `GET /api/integrations` — integration credential status
- `GET /api/config/requirements` — required environment variable names and official setup links

## Render environment variables
Set secrets in Render Dashboard → azad-ai-commander → Environment. Never commit API keys.

| Integration | Variables |
|---|---|
| YouTube Data, YouTube Analytics, Search Console OAuth | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` |
| Facebook / Instagram | `META_APP_ID`, `META_APP_SECRET`, `META_REDIRECT_URI` |
| Gemini | `GEMINI_API_KEY` |
| Groq | `GROQ_API_KEY` |

Credential presence is not proof of OAuth consent, token storage, correct scopes, or live API data. Those flows must be implemented and verified separately.
