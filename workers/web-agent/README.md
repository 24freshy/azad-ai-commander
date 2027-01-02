# AZAD AI WEB AGENT — Browser Worker

Independent Playwright + Chromium worker for AZAD AI COMMANDER. It does not call TinyFish or any hosted browser-agent API.

## Run locally

Build the Docker image and set `WEB_AGENT_WORKER_TOKEN` to a long random secret. Expose port `8090` only through a trusted private network or an HTTPS reverse proxy. `/health` is a liveness endpoint; `POST /v1/run` requires `Authorization: Bearer <token>`.

## Browser API

`POST /v1/run` accepts a public HTTPS URL and a read-only extraction goal. It returns the final URL, page title, headings, links and bounded body text. Viewport screenshots are opt-in with `includeScreenshot: true` and are omitted when the image exceeds the output cap.

Every run uses a fresh isolated browser context. Navigation and browser subrequests are checked against public-address rules. Service workers are blocked, and request size, execution time and extracted output are bounded.

## Commander integration

The Commander registers `azad_web_browser_task` in its existing PostgreSQL task queue. Natural-language commands containing a public HTTPS URL can be routed to this task. The agent remains `planned` until an authenticated live smoke test succeeds through the encrypted Connections vault; only then is its read-only capability enabled in the persistent agent registry.

Task results, retry state and execution history use the existing Commander queue. On a Commander restart the agent returns to `planned` until the worker is re-tested in that deployment. AI planning may select this task only while the verified agent is active, and the target URL must match the URL in the original user command.

## Security and limitations

- Public HTTPS read-only browsing only; no login automation, CAPTCHA/MFA bypass, form submission, publishing, messaging, purchases or account changes.
- The worker URL and bearer token must be stored in the Commander's encrypted Connections vault; never commit secrets.
- Browser HTTPS traffic is forced through a local CONNECT proxy. The proxy resolves each hostname, rejects non-public IPv4 answers, and connects to the selected numeric IP so the browser cannot perform a second DNS lookup (DNS-rebinding/TOCTOU mitigation). IPv6 and non-443 ports are intentionally rejected in this initial policy. Keep the worker private where possible and add provider-level egress restrictions as defense in depth.
- This first integration does not yet provide persistent authenticated browser profiles, a separate public API gateway, a full multi-agent workflow engine or production deployment verification.
- A free hosting plan may sleep and is not a 24/7 guarantee.
