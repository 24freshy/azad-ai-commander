# External AI projects — integration register

This register records the requested upstream projects and the safe integration boundary for AZAD AI COMMANDER. A repository reference or planned agent capability is not an operational integration. Agents remain **planned** until their real runtime, permissions, tests and live execution have been verified.

## 1. TimesFM — Analytics forecasting

- Upstream: https://github.com/google-research/timesfm
- Source-code license: Apache-2.0.
- TimesFM 2.5 pretrained weights: Apache-2.0.
- TimesFM 3.0 pretrained weights: separate non-commercial license; do not self-host these weights for commercial or production use.
- Intended Commander role: optional forecasting adapter for timestamped Search Console, YouTube, site-session and affiliate series.
- Current state: forecasting capability is documented in the Analytics Agent, but there is no inference endpoint, model runtime or successful forecast in production.
- Safe path: use a separately deployed TimesFM 2.5 worker after resource review, or an authorized managed Google Cloud forecasting route. Do not install PyTorch/model weights into the existing small Node.js web service. Google Cloud managed use may incur billing; do not enable it without explicit budget approval.
- Activation gate: authenticated health check, bounded numeric input, bounded horizon, model/version provenance, validated output and an end-to-end test.

## 2. Apify — Research

- Upstream API: https://docs.apify.com/api/v2
- Current state: encrypted token storage, account verification and read-only Apify Store Actor discovery are live.
- Not enabled: billable Actor execution and dataset extraction.
- Safety: keep Actor runs approval-gated until an allowlist, maximum charge, item/output limits, idempotent run tracking and explicit spend authorization are implemented.

## 3. YouTube Agent Skill

- Upstream: https://github.com/utillayer/youtube-agent-skill
- Pinned revision: `e0ac1e7476e71bed780a6e2ae19a929e40146c87`.
- License: MIT; preserve upstream copyright and license notices.
- Pack scope: 12 YouTube-focused skills and 9 Python utilities for research, scripting, title/thumbnail review, editing, chapters, Shorts and retention analysis.
- Current state: upstream pack is reviewed and documented, but is not vendored or executable in the production service. There is no isolated Python runner.
- Safe path: vendor only the pinned revision, preserve LICENSE, run upstream tests, expose a narrow allowlisted Python tool manifest, and validate paths, timeouts and output sizes.
- Publishing: YouTube OAuth currently grants read-only scopes. Upload and publishing are not enabled by this skill pack and require separate write scopes and API implementation.

## 4. Open Generative AI — Media studio

- Upstream: https://github.com/Anil-matcha/Open-Generative-AI
- License: MIT (verify all bundled submodules and model/provider terms independently before redistribution).
- Runtime: separate Next.js/Electron studio with local model support and optional hosted model APIs such as MuAPI. It is not a lightweight Node module or a documented drop-in API server for this Commander.
- Current state: reviewed; not deployed or connected.
- Safe path: keep it as a separate media service/desktop studio. Connect only through a documented authenticated API or a separately built narrow bridge. Do not embed its full desktop app or assume MuAPI generation is free. Generation may incur provider charges and local models require suitable GPU/compute.
- Activation gate: exact API contract, authentication, output storage, cost cap, timeout and verified generated artifact.

## 5. Sellbird — Sales development

- Upstream: https://github.com/ethanplusai/sellbird
- License: AGPL-3.0. Any network deployment or modification must be reviewed for AGPL source-disclosure obligations before distribution.
- Runtime: Python 3.11+, local dashboard, SQLite, a local heartbeat and its own mailbox/provider setup. The upstream agent connection is MCP/stdio and uses a restricted agent token; the dashboard is intentionally loopback-only.
- Capabilities: business discovery, prospect profiling, contact verification, personalized email drafts and reply triage. The app can send email when separately configured; sending is a high-impact external action.
- Current state: Sales Development Agent has been added to the registry as **planned**. Sellbird itself is not installed, running or connected to the Render Commander.
- Safety boundary: do not expose Sellbird's local dashboard to the public internet, do not copy mailbox secrets into the Commander, and do not enable autopilot sending. A future adapter must use Sellbird's restricted agent permissions, keep approval for every send, respect opt-outs and rate limits, and log all actions.
- Activation gate: a user-controlled local Sellbird instance, secure MCP bridge, identity verification, read-only API test, and explicit approval before any outbound email.

## Operational truth

The four upstream projects are not one combined executable. They have different runtimes, licenses, permission models and cost profiles. Keep each isolated and report its own verified status. Do not mark an agent active because a repository was linked or documentation was added.
