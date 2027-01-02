# TinyFish Web Agent — AZAD AI COMMANDER

## Upstream and license

- Open-source integration examples: https://github.com/tinyfish-io/tinyfish-web-agent-integrations (MIT).
- Open-source recipes and SDK examples: https://github.com/tinyfish-io/tinyfish-cookbook (MIT).
- TinyFish hosted TinyAgent service: https://docs.tinyfish.ai/ (commercial hosted service; not itself an open-source self-hosted browser engine).
- API reference/tutorial: https://docs.tinyfish.ai/tinyagent/tutorial

The Commander uses the hosted TinyAgent REST API through a small isolated adapter. It does not vendor the hosted service or claim that TinyAgent itself is self-hosted/open-source.

## Implemented boundary

- `lib/tinyfish-agent.js` calls the official `POST https://agent.tinyfish.ai/v1/automation/run-sse` endpoint using `X-API-Key`.
- Only public HTTPS target URLs are accepted; local hostnames and IP-literal targets are rejected.
- Goal text is bounded to 4,000 characters.
- The adapter marks a run successful only after receiving a provider `COMPLETE` event.
- A missing/failed stream is an error, not success.
- The API key must be stored in the encrypted Commander vault as `TINYFISH_API_KEY`; never commit it or place it in chat.
- Browser automation consumes TinyFish wallet balance. Every run must be explicitly authorized by the user; do not trigger a paid run as a connection test.

## Current activation status

The TinyFish specialist is registered as planned until the user's API key is saved and a controlled test is approved and verified. This repository change alone does not connect an account, authorize wallet spending, or make the agent operational.

## Recommended use

Use TinyFish for browser-only workflows that cannot be completed with public Search/Fetch or official APIs. Prefer free Search/Fetch for simple research. Keep authenticated actions, form submission, publishing, purchases, and account changes behind explicit approval. Follow site terms, robots/policies, rate limits, and provider usage limits.
