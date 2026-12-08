// VERSION 4: UI SDK components AND your own tools, on one page.
// The two don't compete. WebMCP is just a list of tools: UI SDK adds three
// generic ones, and src/webmcp/tools.ts adds four that know your product.
// The tools file is the same one /webmcp/ uses, unchanged, because it only
// talks to the small CharacterApi each screen provides.
import { createAgent, registerTools } from "@ui-sdk/react/agent"
import { agentTools } from "@ui-sdk/core/agent"
import { askForConfirmed, mount } from "../screens/ui-sdk-mmo"
import { connectTools } from "../webmcp/tools"

const agent = createAgent()
registerTools(agent, { allow: askForConfirmed })
Object.assign(window, { __agent: agent, __agentTools: agentTools })

mount(document.getElementById("root")!, connectTools)
document.body.dataset.mounted = ""
