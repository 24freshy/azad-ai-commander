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


## Encrypted token vault readiness
The Google OAuth flow currently keeps access tokens and sessions in process memory. Persistent storage is **not active** until both variables below are configured:
- `DATABASE_URL` — the Render PostgreSQL **internal** connection URL linked to this web service.
- `TOKEN_ENCRYPTION_KEY` — a dedicated 32-byte encryption key encoded as 64 hexadecimal characters. Keep it private and back it up securely.

The readiness endpoint reports whether these variables are present; presence alone does not prove database connectivity, schema migration, encryption, or persistence. Do not store OAuth tokens until the vault implementation and its integration tests are complete. The currently provisioned free PostgreSQL database expires on 2027-01-31; do not treat it as permanent storage.
