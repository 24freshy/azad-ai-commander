# Apify integration for AZAD AI COMMANDER

## What "Apify AI" means

Apify AI is the natural-language agent inside Apify Console. AZAD AI COMMANDER integrates with the Apify Platform API and Actor ecosystem, rather than treating the Console chat agent as an embeddable API.

Official references:
- Apify API: https://docs.apify.com/api/v2
- Agent quickstart: https://docs.apify.com/agents/quickstart
- Integration guidance: https://docs.apify.com/integrations/integrate

## Implemented in this repository

- Apify is listed in the central integration registry.
- `APIFY_API_TOKEN` can be saved through the Settings screen and encrypted PostgreSQL vault.
- `POST /api/integrations/apify/test` validates the token using `GET https://api.apify.com/v2/users/me` with the recommended Bearer authorization header.
- The verification response exposes only the Apify username, never the token.
- Test failures are returned as failures; configured credentials alone do not mean the integration is connected.

## Execution and cost boundary

Actor execution is deliberately not enabled by the connection test. Starting Actors may consume Apify platform credits or paid usage. Before enabling Actor-run tasks, implement:
1. A strict Actor allowlist or user-approved Actor selection.
2. Per-run `maxTotalChargeUsd` and `maxItems` limits.
3. Persistent run IDs and bounded status polling/webhook handling.
4. Dataset output size limits, sanitization, and provenance.
5. Approval for any non-zero spend until the user explicitly authorizes a budget.
6. Retry rules that never duplicate billable Actor runs.

Use the Authorization Bearer header. Do not put tokens in query strings, logs, browser storage, or chat.

## Current activation status

Apify API account verification is implemented, but the Actor execution agent is not yet active. No Actor run is started automatically and no Apify spending is initiated by this integration.
