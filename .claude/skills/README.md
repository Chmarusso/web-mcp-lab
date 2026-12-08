# Agent skills bundled with this starter

Three skills, copied unchanged from their source repos on 2026-12-08. They were picked by GitHub stars of the source repo among skills that cover WebMCP, MCP servers, or UI SDK and have a licence that allows redistribution.

Claude Code loads them automatically when you open this folder. For other agents, copy a folder into the place your agent reads skills from (for example `.agents/skills/`).

| Skill | What it helps with | Source | Stars | Licence |
|---|---|---|---|---|
| `mcp-builder` | Building MCP servers (TypeScript SDK v2 or Python), tool design, evaluation | [anthropics/skills](https://github.com/anthropics/skills/tree/main/skills/mcp-builder) @ `c82f95bc9d` | 205,672 | Apache-2.0 (`LICENSE.txt`) |
| `ui-sdk` | Building with UI SDK components, including making them agent-ready | [vercel-labs/ui](https://github.com/vercel-labs/ui/tree/main/packages/core/skills/ui-sdk) | 8,768 | Apache-2.0 (`LICENSE`) |
| `build-webmcp-tools` | Designing, writing, auditing and testing WebMCP tools (vanilla, React, Angular, declarative forms, `evals.json`) | [GoogleChromeLabs/webmcp-tools](https://github.com/GoogleChromeLabs/webmcp-tools/tree/main/webmcp-skills/skills/build-webmcp-tools) @ `8d62ef174b` | 816 | Apache-2.0 (`LICENSE`, `NOTICE`) |

Notes:
- `build-webmcp-tools` is copied without its `evals/` folder (the skill's own test fixtures, about 100 KB).
- `mcp-builder/scripts/` holds an optional Python evaluation harness. It calls the Anthropic API and needs your own API key. Nothing in this starter runs it.

## Try them

- "Use build-webmcp-tools to audit the tools in `src/webmcp/tools.ts`."
- "Use mcp-builder to add a `delete_character` tool to `mcp-server/server.js` and extend the self-check."
- "Use ui-sdk to add a 'Background story' step to `src/screens/ui-sdk-mmo.tsx`."

## Also worth a look (not bundled)

- [agentcathq/webmcp-react](https://github.com/agentcathq/webmcp-react) (92 stars, MIT): `webmcp-setup` and `webmcp-add-tool` skills for React apps.
- [opentiny/webmcp-sdk](https://github.com/opentiny/webmcp-sdk) (129 stars, MIT): skills for driving WebMCP pages from a CLI.
- [qdhenry/Claude-Command-Suite](https://github.com/qdhenry/Claude-Command-Suite) (1,366 stars): has a `webmcp` skill, but the repo has no licence file, so it is not copied here.
- `evaluate-webmcp-tools-with-extension` in the same Chrome Labs repo: for the paid, model-in-the-loop eval modes.
