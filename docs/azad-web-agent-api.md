# AZAD AI WEB AGENT API

The versioned API is served by AZAD AI COMMANDER. It becomes available in production after the feature pull request is merged and deployed.

## Base URL

- Current Render host after deployment: `https://azad-ai-commander.onrender.com/v1`
- Intended custom host after DNS/TLS configuration: `https://api.azadcommander.com/v1`

## Authentication

Create an API key in **Settings → AZAD API Keys** after signing in to Commander.

- `read`: read tasks, agents, usage, sessions, worker status and analytics.
- `operator`: read access plus task submission and cancellation.
- Keys are shown once, stored as SHA-256 hashes, and can be rotated or revoked.
- Default daily request quota: 1,000 requests per key.
- Per-key rate limit: 120 requests per minute.
- Send keys only in the `Authorization: Bearer` header. Never put them in URLs or source control.

## Endpoints

| Method | Endpoint | Permission |
|---|---|---|
| POST | `/tasks` | operator |
| GET | `/tasks` | read |
| GET | `/tasks/:id` | read |
| GET | `/tasks/:id/result` | read |
| GET | `/tasks/:id/events` | read |
| POST | `/tasks/:id/cancel` | operator |
| GET | `/agents` | read |
| GET | `/health` | read |
| GET | `/usage` | read |
| GET | `/sessions` | read |
| GET | `/workers` | read |
| GET | `/analytics` | read |
| POST | `/schedules` | operator |
| GET | `/schedules` | read |
| DELETE | `/schedules/:id` | operator |

All task reads are scoped to the API key owner's account. Task event details are sanitized before persistence.

## Submit a browser task

```bash
curl -X POST "$AZAD_API_BASE/tasks" \
  -H "Authorization: Bearer $AZAD_API_KEY" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: research-example-domain-001" \
  -d '{
    "taskType": "azad_web_browser_task",
    "payload": {
      "url": "https://example.com/",
      "goal": "Extract the page title and main headings"
    }
  }'
```

The browser worker only permits public HTTPS navigation and bounded read-only extraction. A saved browser session can be attached using its UUID in `payload.browserSessionId`; the session must belong to the same Google account that owns the API key.

## Check a task

```bash
curl "$AZAD_API_BASE/tasks/TASK_ID" \
  -H "Authorization: Bearer $AZAD_API_KEY"
```

## Create a recurring schedule

```bash
curl -X POST "$AZAD_API_BASE/schedules" \
  -H "Authorization: Bearer $AZAD_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "taskType": "system_health_audit",
    "payload": {},
    "runAt": "2027-01-03T10:00:00Z",
    "intervalMinutes": 60
  }'
```

One-time schedules omit intervalMinutes. Recurring intervals are limited to 5 minutes through 30 days. Scheduled jobs run only while the Commander service is awake; a free-tier service may sleep and delay execution.

## Check usage

```bash
curl "$AZAD_API_BASE/usage" \
  -H "Authorization: Bearer $AZAD_API_KEY"
```

## Oracle Cloud Object Storage (backup destination)

The Commander Connections page now provides a secure OCI setup form. It stores the five connection values in the encrypted PostgreSQL vault and verifies the private bucket using a signed S3-compatible `HeadBucket` request (AWS Signature Version 4). This connection is separate from the Render PostgreSQL connection. Configure it only after creating a private bucket in your Oracle Cloud tenancy. A successful test verifies credentials and bucket access; it does not upload or modify objects.

Required Commander integration settings (store through the authenticated encrypted integration setup; never commit these values or paste credentials into chat):

- `OCI_OBJECT_STORAGE_NAMESPACE`: Object Storage namespace for the tenancy.
- `OCI_OBJECT_STORAGE_BUCKET`: private bucket name dedicated to Commander backups.
- `OCI_OBJECT_STORAGE_REGION`: OCI region identifier for that bucket (for example, the region shown in the OCI Console).
- `OCI_OBJECT_STORAGE_ACCESS_KEY` and `OCI_OBJECT_STORAGE_SECRET_KEY`: S3-compatible Customer Secret Key pair created for a dedicated least-privilege OCI user.

Use a dedicated OCI user/group policy scoped to the backup bucket only. Do not make the bucket public and do not grant tenancy-wide administration permissions. Keep object versioning/retention enabled where available.

**Important:** registering this integration does not itself upload a backup. The backup writer, scheduled export, retention cleanup and restore verification must be implemented and tested separately before the database is considered protected. No OCI credentials or bucket have been provisioned by this code change.

## Security and availability

- HTTPS is required for browser target URLs.
- Private IPs, loopback, link-local and cloud metadata targets are blocked by the worker.
- CAPTCHA/MFA bypass and consequential external actions are not supported.
- Render Free services may sleep and are not guaranteed to run 24/7.
- The custom API hostname is not live until its DNS records and TLS validation are complete.
