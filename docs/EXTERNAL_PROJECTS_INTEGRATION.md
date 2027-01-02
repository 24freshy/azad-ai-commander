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
- Current state: upstream pack is reviewed and documented. The repository now contains an isolated Python 3.11 runner container pinned to the upstream revision. It exposes only nine fixed utility scripts over an authenticated API; it has no shell or arbitrary command endpoint. Requests are size-limited, tool execution is time-limited, outputs are bounded, and the process runs as an unprivileged user. The Commander has a same-origin, Google-session-protected verification adapter that checks the public HTTPS worker's authenticated `/health` response, exact pinned revision and all nine tool identifiers, with DNS/IP checks to reject private-network targets. The worker image is implemented in GitHub but has not yet been deployed or connected.
- Runner health contract: `GET /health` with `Authorization: Bearer <token>` must return `{ "service": "youtube-agent-skill-runner", "revision": "e0ac1e7476e71bed780a6e2ae19a929e40146c87", "tools": ["hookscore", "scriptcheck", "title", "sourcekit", "deadair", "chapters", "retention", "shorts", "swipe"] }`.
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

## 6. MoneyPrinterTurbo — Short-video production

- Upstream: https://github.com/harry0703/MoneyPrinterTurbo
- Pinned upstream revision inspected on 2027-01-02: `2952bc1e2fd38cc237ac855c7c6bf246d5f07598`.
- License: MIT; preserve the upstream LICENSE and notices if any source is vendored.
- Runtime: official Python package `mpt`, Python 3.11+, with a WebUI and CLI. It assembles scripts, footage, narration, subtitles, background music and rendered short videos. Its dependency stack is substantial and includes FFmpeg/media and speech components.
- API surface inspected: FastAPI application with a ping endpoint and authenticated v1 video/task routes. When API-key authentication is enabled, requests use the `x-api-key` header. Video creation is a billable/compute-intensive side effect depending on selected providers and materials.
- Commander changes: Video Production Agent now declares `moneyprinterturbo_video_generation` as a planned capability; the integration registry expects `MONEYPRINTERTURBO_BASE_URL` and `MONEYPRINTERTURBO_API_KEY` and reports their absence instead of claiming a connection.
- Current state: MoneyPrinterTurbo is **not deployed or connected**. No video task is dispatched and no provider/API spend is triggered by this registry change. The Render Node service is not a suitable place to install the full Python/media stack.
- Safe activation path: deploy MoneyPrinterTurbo as a separate isolated worker/service with persistent storage and a bounded queue; configure API-key authentication; connect its HTTPS API through a narrow adapter; enforce per-job approval/spend limits; poll task state; download output into controlled storage; verify the file with ffprobe before marking a render complete.
- Activation gate: authenticated ping/API test, bounded request schema, provider allowlist, max duration/resolution/parallel jobs, explicit cost authorization, task timeout/retry policy, output integrity check and an end-to-end render test.

## 7. TinyFish Web Agent — priority browser automation

- Upstream open-source integration examples: https://github.com/tinyfish-io/tinyfish-web-agent-integrations (MIT); cookbook and agent skills: https://github.com/tinyfish-io/tinyfish-cookbook (MIT).
- Hosted service: TinyFish TinyAgent API, documented at https://docs.tinyfish.ai/tinyagent/tutorial. The hosted browser automation service is not itself an open-source self-hosted runtime.
- Commander implementation: `lib/tinyfish-agent.js` uses the official SSE API, validates public HTTPS targets, bounds goal size and requires a provider COMPLETE event before returning success.
- Registry: `tinyfish_web_agent` is registered as planned until credentials are saved and authentication is verified.
- Integration registry: `TINYFISH_API_KEY` is accepted by the encrypted setup vault. `POST /api/setup/test-tinyfish` verifies the key through the read-only wallet endpoint and does not launch a browser run.
- Execution: `POST /api/integrations/tinyfish/run` requires an authenticated Commander session, same-origin request, verified API key, rate limit and explicit `confirmCost: true` for every run. TinyAgent automation may consume wallet balance; never use it as an unattended connection test.
- Safety: only public HTTPS targets are accepted; local hostnames, IP literals, URL credentials and non-HTTPS URLs are rejected. Authenticated/high-impact actions, form submissions, purchases, publishing and account changes require explicit approval.
- Current state: adapter and server routes are implemented in the feature branch. No TinyFish API key has been added to the Commander vault, no live API authentication has been verified and no paid automation has been run. The agent is not operational yet.

## Operational truth

The upstream projects are not one combined executable. They have different runtimes, licenses, permission models and cost profiles. Keep each isolated and report its own verified status. Do not mark an agent active because a repository was linked or documentation was added.

## Commander integration registry and encrypted setup

The Commander integration registry now includes explicit service connection requirements for TimesFM, the YouTube Agent Skill runner, Open Generative AI and Sellbird, alongside MoneyPrinterTurbo. Their URL/token fields are accepted by the existing same-origin, rate-limited setup endpoint and stored through the encrypted PostgreSQL vault. The status API reports only configured/missing fields and never returns credential values.

These entries are configuration readiness only: they do not imply the upstream project has been deployed, its API contract has been validated, or its agent is operational. The modules endpoint explicitly reports TimesFM, the YouTube runner, Open Generative AI and Sellbird as unavailable until their runtime bridges are implemented and tested. Do not enter these values until the corresponding isolated service exists and its authentication contract is confirmed.


### YouTube Agent Skill runner service and verification adapter

The Commander exposes `POST /api/integrations/youtube-skill/test`. It requires the existing authenticated Google Commander session and same-origin request, encrypted vault readiness, and the two encrypted runner settings. The adapter rejects non-HTTPS URLs, embedded URL credentials, IP literals, local/internal hostnames and DNS results resolving to non-public addresses. Redirects are disabled. A successful check persists only a verification timestamp in the encrypted vault and changes the module readiness state; it does not enable YouTube publishing. No runner credentials or endpoints are currently configured, so the module remains `not_installed`.


Runner implementation: `workers/youtube-skill-runner/` contains the pinned Docker build and Python service. Its authenticated `POST /v1/run` accepts only the nine named utilities (hook scoring, script checking, title/thumbnail checks, source indexing/search, dead-air analysis, chapters, retention, Shorts extraction and channel outlier analysis). Input text is written to per-request temporary files and passed as fixed argv to the upstream scripts; no user-controlled command or file path is accepted. The runner image is built in CI, but the service still needs a hosting target, a strong `RUNNER_TOKEN`, and matching encrypted Commander settings before it can be live-verified.
