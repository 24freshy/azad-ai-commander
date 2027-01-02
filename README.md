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
| YouTube Data, YouTube Analytics, Search Console and Gmail read-only OAuth | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` |
| Facebook / Instagram | `META_APP_ID`, `META_APP_SECRET`, `META_REDIRECT_URI` |
| Gemini | `GEMINI_API_KEY` |
| Groq | `GROQ_API_KEY` |
| Apify Actors API | `APIFY_API_TOKEN` (save through Settings → Apify; encrypted vault) |

Credential presence is not proof of OAuth consent, token storage, correct scopes, or live API data. Those flows must be implemented and verified separately.


## Encrypted token vault readiness
The Google OAuth flow supports encrypted PostgreSQL persistence. When both variables below are configured and the database initializes successfully, OAuth tokens, account metadata, and the Commander session identifier are encrypted and stored in PostgreSQL. Without an operational vault, OAuth persistence is disabled and the service remains in memory-only mode:
- `DATABASE_URL` — the Render PostgreSQL **internal** connection URL linked to this web service.
- `TOKEN_ENCRYPTION_KEY` — a dedicated 32-byte encryption key encoded as 64 hexadecimal characters. Keep it private and back it up securely.

The `/health` endpoint reports whether the vault is operational, not merely whether variables exist. The service creates its vault table automatically and uses AES-256-GCM authenticated encryption. If initialization fails, OAuth connection will fail closed rather than silently storing tokens in memory. Do not change or lose the encryption key after storing tokens; doing so makes existing records unreadable. The currently provisioned free PostgreSQL database expires on 2027-01-31; do not treat it as permanent storage.

## Gmail read-only integration

The existing Google OAuth connection now requests the Gmail `gmail.readonly` scope in addition to the existing YouTube and Search Console read-only scopes. Enable the Gmail API in the same Google Cloud project, then reconnect Google in Commander and approve the additional permission. If the OAuth consent screen is in Testing, add the Google account as a test user first.

The inbox endpoint is `GET /api/gmail/messages`. It returns up to 20 message headers (From, To, Subject, Date), Gmail snippets and unread state. It does not fetch full message bodies and has no send, compose, delete or modify capability. Gmail access is available only to an authenticated Commander session after the read-only scope is granted. Google may require OAuth app verification before unrestricted production use because Gmail scopes are sensitive/restricted.
