# AZAD YouTube Agent Skill Runner

Isolated, standard-library-only Python service for the nine utilities in
[utillayer/youtube-agent-skill](https://github.com/utillayer/youtube-agent-skill),
pinned to `e0ac1e7476e71bed780a6e2ae19a929e40146c87` (MIT).

## Security and scope

- Bearer-token authentication on every route; set `RUNNER_TOKEN` to a random secret of at least 32 characters.
- `GET /health` returns the exact service ID, pinned revision and allowlisted tools required by the Commander verification endpoint.
- `POST /v1/run` dispatches only nine fixed scripts; no shell, arbitrary path, package install, URL fetch or arbitrary command interface.
- 1 MiB request limit, 256 KiB output limit, 12-second execution timeout, bounded arguments and temporary per-request input files.
- Runs as an unprivileged user. Keep the service private where the hosting platform supports private networking.
- No YouTube login, upload or publishing capability. Inputs are user-supplied script/transcript/CSV/JSON text.

## Run

Build the container and set `RUNNER_TOKEN` in the worker's secret environment. Never commit the token.
The Commander requires `YOUTUBE_SKILL_RUNNER_URL` and `YOUTUBE_SKILL_RUNNER_TOKEN` in its encrypted vault; the URL must be public HTTPS and the token must match.

## API

`POST /v1/run` body examples:

```json
{"tool":"hookscore","input":{"hook":"Why do viewers leave before thirty seconds?"}}
{"tool":"title","input":{"title":"How to Choose a Hiking Backpack","thumb":"5 FIT CHECKS"}}
{"tool":"chapters","input":{"transcript":"...SRT or VTT text...","target":7}}
```

Tool names: `hookscore`, `scriptcheck`, `title`, `sourcekit`, `deadair`, `chapters`, `retention`, `shorts`, `swipe`.

All output is analysis assistance, not a prediction of views or an auto-publish action.
