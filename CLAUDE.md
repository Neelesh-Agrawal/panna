# Panna

Read [PLAN.md](PLAN.md) fully before building; it is the source of truth for scope, order and rules. [RESEARCH.md](RESEARCH.md) has the competitor research.

- Hackathon deadline: 12 AM IST between 29 and 30 Dec 2026. Commit and push before midnight IST every night.
- Never commit `.env`. The Sarvam key is `SARVAM_API_KEY`, used on the server only.
- Design: follow PLAN.md section 4b (a premium book feel). Never add AI-looking UI (sparkles, gradients, chat bubbles, "AI-powered"). Design every state, and check every viewport.
- Blind-first: after one tap, the Listen only profile must work with no clicks (PLAN.md section 4). Say exactly how voice was tested (scripted harness or a real phone).

## Sarvam AI

Before writing or changing code that calls Sarvam AI, read
https://docs.sarvam.ai/api/developer-tools/build-with-ai.md and follow its
"Instructions for AI agents".
Look up every endpoint, parameter and model ID in the docs (append `.md` to a
page URL, or use the sarvam-docs MCP server) instead of relying on memory.
Use the official `sarvamai` SDK and read the key from SARVAM_API_KEY.
