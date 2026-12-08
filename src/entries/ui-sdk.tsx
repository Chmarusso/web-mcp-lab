// VERSION 3: the same wizard built from UI SDK components.
// You write no tools: the components describe themselves.
import { createAgent, registerTools } from "@ui-sdk/react/agent"
import { agentTools } from "@ui-sdk/core/agent"
import { mount } from "../screens/ui-sdk-mmo"

// Create the bridge before the components, so it hears each one as it's made.
const agent = createAgent()

// Registers snapshot / query / act with the browser through WebMCP.
// `allow` runs for every step an agent asks for; return false to refuse one.
// In a browser without WebMCP this does nothing.
registerTools(agent, { allow: () => true })

// For poking around in the console: __agent.snapshot()
Object.assign(window, { __agent: agent, __agentTools: agentTools })

mount(document.getElementById("root")!)
document.body.dataset.mounted = ""
