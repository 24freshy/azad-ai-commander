# YouTube Agent Skill integration

## Upstream source

- Repository: https://github.com/utillayer/youtube-agent-skill
- Pinned upstream revision: `e0ac1e7476e71bed780a6e2ae19a929e40146c87`
- License: MIT (upstream README)
- Pack: 12 task-focused YouTube skills and 9 small Python utilities.
- The pack is designed for agent runtimes that can load `SKILL.md` instructions and invoke local Python tools.

## Skill coverage

The upstream pack covers research, scripting, packaging (title/thumbnail), editing, Shorts, chapters, retention, SEO, comments, planning, virality, and channel audits. Its tools include hook scoring, script checks, title/thumbnail checks, transcript editing, chapter generation, retention analysis, and Shorts extraction.

## AZAD AI COMMANDER integration boundary

The source has been reviewed and pinned, but it is not yet an executable service integration. This Node.js Render service does not currently provision a Python skill runner or local YouTube skill directory. The YouTube Operations Agent therefore remains `planned`; it must not be shown as ready or used to claim that videos have been researched, scored, edited, uploaded, or published.

Google OAuth in this application currently grants read-only YouTube and YouTube Analytics scopes. Upload and publishing require a separate reviewed authorization scope and actual API implementation. The skill pack does not grant YouTube API access and does not publish videos by itself.

## Safe activation path

1. Vendor the required upstream skill folders and their referenced Python files at the pinned revision; retain the MIT license and upstream attribution.
2. Add an isolated Python 3 runner with an allowlisted tool manifest. Never expose arbitrary shell execution to model output.
3. Validate file paths, input size, execution time, output size, and subprocess exit status.
4. Run the upstream test suite in CI and add Commander-specific contract tests.
5. Expose narrow typed operations to the YouTube agent (for example hook scoring, script validation, title/thumbnail review, chapter validation).
6. Keep publishing separate and disabled until YouTube write scopes, upload implementation, and user approval are verified.
7. Change the agent from `planned` to `active` only after a live end-to-end execution and output verification.

## Verification policy

A generated script or metadata package is a draft, not a published video. Report a tool run as successful only when the runner exits successfully and the expected output passes schema and content checks. Report upload/publish status only after the YouTube API confirms it.
