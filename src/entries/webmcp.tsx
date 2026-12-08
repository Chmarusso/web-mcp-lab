// VERSION 2: exactly the same screen as /plain/, plus one file of tools.
// `connectTools` receives a small API over the wizard's own state.
import { mount } from "../screens/base-ui-mmo"
import { connectTools } from "../webmcp/tools"

mount(document.getElementById("root")!, connectTools)
document.body.dataset.mounted = ""
