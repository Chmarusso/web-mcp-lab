# Agent-ready starter: one character creator, five doors

![One real run per version: the regular UI took 24 tool calls, 59 s and $0.141; WebMCP took 3 calls, 15 s and $0.034; UI SDK 8 calls, 30 s and $0.072; UI SDK plus your tools 3 calls, 23 s and $0.040](docs/benchmark.png)

An MMO character creator (a five-step wizard) with five ways in for an AI agent. The wizard, its look and its rules are the same everywhere (`src/mmo.ts`), so the only thing that changes is the door.

| Page | Door | What you write |
|---|---|---|
| `/plain/` | **Regular UI.** The agent reads the page and clicks through five steps | Nothing |
| `/webmcp/` | **WebMCP.** The page offers four tools the agent can call | `src/webmcp/tools.ts` |
| `/ui-sdk/` | **UI SDK.** The components register generic tools themselves | 2 lines in `src/entries/ui-sdk.tsx` |
| `/ui-sdk-tools/` | **UI SDK + your tools.** Both sets on one page | `connectTools` passed to the UI SDK screen |
| `/declarative/` | **A plain HTML form** as a tool | 2 attributes on a `<form>` |
| `mcp-server/` | **MCP server.** The same job with no browser | `server.js` |

`/plain/` and `/webmcp/` render the same screen (`src/screens/base-ui-mmo.tsx`, Base UI + React). The WebMCP page passes it one extra argument: the tools.

## Run it (2 minutes)

```
npm install
npm start
```

1. Use Chrome 149 or newer. Open `chrome://flags/#enable-webmcp-testing`, set **Enabled**, relaunch.
2. Open http://localhost:5599 and pick a version.
3. On `/webmcp/`, open DevTools → **Application** → **WebMCP**. You should see `get_character_options`, `get_character`, `update_character` and `create_character`. Pick `update_character`, press **Run tool** with `{"race":"Elf","class":"Mage"}` and watch the hero card change.
4. On `/ui-sdk/`, the same pane shows `snapshot`, `query` and `act`.

Without the flag every page still works as a normal wizard.

## Race the three versions

With `npm start` running, in a second terminal:

```
npm run compare -- --dry     # scripted, no model, free
npm run compare              # a real agent (needs the Claude Code CLI; about $0.25 a round)
npm run compare -- --runs 3 --headed --decor     # visible windows with the full skin, for recording
```

Each version gets the same task: create Lyra Moonwhisper, an Elf Mage with long hair, 168 cm, glowing eyes, attributes 3/4/9/4, on NA Dawn. The harness counts tool calls, text the agent had to read, time, tokens and cost, and checks that exactly one character was saved with exactly those values.

One real run on 2026-12-08 (Claude Sonnet, Chrome 158):

| Version | Tool calls | Text read | Time | Tokens | Cost | Correct |
|---|---|---|---|---|---|---|
| Regular UI | 24 | 27.9k | 59 s | 309.5k | $0.141 | yes |
| WebMCP (your tools) | 3 | 0.4k | 15 s | 33.1k | $0.034 | yes |
| UI SDK (generic tools) | 8 | 7.5k | 30 s | 92.5k | $0.072 | yes |
| UI SDK + your tools | 3 | 0.4k | 23 s | 38.6k | $0.040 | yes |

Read this as a demo, not a benchmark: one run, one model, and the same person wrote all three versions. Raw logs are in `compare/results/2026-12-08/`.

The last row was a separate run of the same task (`--arms ui-sdk-tools`). With seven tools on the page, three generic and four of yours, the agent used only `update_character` and `create_character`.

What the agents said afterwards:
- **Regular UI**: the custom dropdowns took two clicks each, one click timed out behind an open popup, and "the page showed no success message".
- **WebMCP**: "One update call set every field." Three calls, including the one that says it's done.
- **UI SDK**: "my first all-in-one call failed at the Hair style step". The generic tools only see the wizard step that is on screen, so it went step by step.

Both tool versions are called through the browser's own WebMCP API (`document.modelContext.getTools()` and `executeTool()`), the same way a browser agent reaches them. The numbers use `?plain`, which hides the decorative step rail and hero card; with `--decor` the regular UI reads more text.

## UI SDK and your own tools together

They don't compete. WebMCP is a list of tools: UI SDK's `registerTools` adds three generic ones, and `src/webmcp/tools.ts` adds four that know your product. `/ui-sdk-tools/` has both, and the tools file is the same one `/webmcp/` uses, unchanged. That works because the tools only talk to a small `CharacterApi` (`get`, `update`, `create`) that each screen provides over its own state.

A sensible split: write business tools for the main jobs, and let the generic tools cover everything you didn't write a tool for.

## Why the WebMCP tools are shaped this way

`src/webmcp/tools.ts` is the file to copy. The choices in it:

1. **Business-level tools, not field-level ones.** `update_character` takes any part of the character in one call. The five wizard steps stop mattering, which is why it needs 3 calls where the generic tools need 8.
2. **Human labels in and out.** The agent sends `"NA Dawn"`, never `na-dawn`.
3. **Every answer carries the state.** `update_character` returns the whole draft, the points left and what still blocks creating it. The agent doesn't need a second call to check.
4. **Errors the agent can act on.** `Unknown race "Gnome". Choose one of: Human, Elf, Dwarf, Orc.`
5. **One set of rules.** `problems()` in `src/mmo.ts` is used by the wizard, the tools and the MCP server, so an agent can't create a character a person couldn't.
6. **Success only after it really happened.** `create_character` saves, moves the wizard to Review and shows a notice on the page. The screen renders that with `flushSync` before the tool answers. A second call is refused, and so is a call after the person already pressed the button.
7. **Nothing is dropped silently.** An unknown field, attribute or cosmetic, or a value of the wrong type, is an error that names the valid choices. Nothing is applied until the whole input is valid.
8. **Honest annotations.** `readOnlyHint` on the two read tools, `consequentialHint` on `create_character`.

## Test it

```
npm run test:smoke     # WebMCP tools, with the page running. Expect: Passed steps: 5/5
npm run mcp:test       # MCP server. Expect: MCP self-check passed: 3 tools, 7 calls.
npm run typecheck
```

`test:smoke` runs [webmcp-evals](https://github.com/GoogleChromeLabs/webmcp-tools/tree/main/webmcp-evals) in `smoke` mode: it opens `/webmcp/` in your Chrome and calls the tools listed in `evals.json` directly. No LLM, no API key, so it fits in CI. Rename a tool or a field and it fails.

## The MCP server

```
npm run mcp            # runs on stdio
npm run mcp:inspect    # lists the tools with the MCP Inspector CLI
npx @modelcontextprotocol/inspector node mcp-server/server.js   # interactive UI
```

To use it from Claude Code: `claude mcp add characters -- node /absolute/path/to/mcp-server/server.js`.

Tools: `get_character_options`, `create_character`, `list_characters`. Compare `mcp-server/server.js` with `src/webmcp/tools.ts`:

| | WebMCP | MCP server |
|---|---|---|
| Runs | In the person's tab | As its own process or service |
| Login | The person's existing session | Your own auth (OAuth for remote servers) |
| Sees the half-filled wizard | Yes, so it has a draft to update | No, so one call creates a whole character |
| Works without a browser | No | Yes |

Built on the TypeScript SDK v2 (`@modelcontextprotocol/server`). It serves stdio only; add the SDK's HTTP handler for a remote server. It imports `src/mmo.ts` directly, which needs Node 22.18 or newer.

## Agent skills included

`.claude/skills/` has three skills, so your coding agent can extend this starter properly: `build-webmcp-tools` (Chrome Labs), `mcp-builder` (Anthropic) and `ui-sdk` (Vercel). Sources, star counts and licences are in `.claude/skills/README.md`.

## Make it yours

1. Find the one or two things people come to your app to do. Write a tool for each, named after the job.
2. Give the tool layer a small API over your real state, the way `connect` does in `src/screens/base-ui-mmo.tsx`. Tools should go through the same state your buttons use.
3. Keep 3 to 7 tools.
4. Move your validation somewhere both the UI and the tools can call.
5. Add one eval per tool to `evals.json`.

## Gotchas found while building this

- **A wizard hides fields from generic tools.** Only the mounted step is visible to UI SDK's `act`. A business-level tool, or keeping steps mounted, fixes that.
- **Don't call `form.reset()` in a declarative form's submit handler.** During an agent call it cancels the tool and the agent gets `Canceled`. Clear the fields by hand (see `declarative/index.html`).
- **`toolautosubmit`** lets the agent submit the form. Remove it and the form is only filled in; the person has to press the button.
- **`executeTool(tool, input)`** takes the Tool object from `getTools()` and the input as an object, not a name and a JSON string.
- It's `document.modelContext`. `navigator.modelContext` was removed in Chrome 152, so older tutorials fail.
- For real visitors (no flag) your site needs an origin trial token. The trial runs from Chrome 149 to 162.
- In the first run the regular and UI SDK screens showed no success message after creating, and two of three agents remarked on it. Every screen now shows one and disables the button, so a second click can't save the character twice. It's worth doing in any real app.
- **Mark the irreversible button for UI SDK.** The dialog's "Yes, create" carries `data-agent-confirm`, and `registerTools` gets an `allow` that asks the person for those steps. With `allow: () => true` an agent could create the character through `act` without anyone saying yes. Its text differs from the "Create character" trigger on purpose: a press looks at the buttons already on the page first.

## Status

WebMCP is a W3C Community Group draft in a Chrome origin trial, and the form attributes are not in the spec yet. UI SDK is a beta (`0.1.0-beta.24`). Treat all of this as an add-on to your app, not something it depends on.

Tested on 2026-12-08 with Chrome 158, Node 24, Vite 8, webmcp-evals 0.1.1 and the MCP TypeScript SDK 2.4.

The compare harness and the two wizard screens are adapted from the agent benchmark in [vercel-labs/ui](https://github.com/vercel-labs/ui) (Apache-2.0).
