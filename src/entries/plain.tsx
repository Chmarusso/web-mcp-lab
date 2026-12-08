// VERSION 1: the character creator as a normal React app (Base UI components).
// No agent code. An agent has to read the page and click through five steps.
import { mount } from "../screens/base-ui-mmo"

mount(document.getElementById("root")!)
document.body.dataset.mounted = ""
