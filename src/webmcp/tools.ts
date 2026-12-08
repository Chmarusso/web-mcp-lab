// Everything WebMCP-specific lives in this file. The wizard works without it;
// this adds a faster door for agents.
//
// Design choices worth copying:
// - Business-level tools, not field-level ones. `update_character` takes any
//   part of the character in one call, so the five wizard steps don't matter.
// - Human labels in, human labels out ("Elf", "NA Dawn"). No internal ids.
// - Every answer says what the state is now and what is still wrong.
// - `create_character` succeeds only after the character is really saved.
import {
  attribute,
  attributes,
  type Character,
  type CharacterApi,
  classes,
  cosmetics,
  hairStyles,
  height,
  labelOf,
  pointBudget,
  pointsLeft,
  problems,
  races,
  servers,
} from "../mmo"

type Option = { value: string; label: string }
const labels = (list: Option[]) => list.map((item) => item.label)
// "na dawn", "NA Dawn" and "na-dawn" all find the same option.
const key = (text: string) => text.toLowerCase().replace(/[^a-z]+/g, "-")
const find = (list: Option[], text: string) =>
  list.find((item) => item.value === key(text))?.value
const attributeKey = (item: Option) => item.value
const cosmeticKey = (item: Option) => item.value.replace(/-/g, "_")

// What the agent reads back: labels, the running total, and what's left to fix.
function describe(character: Character) {
  return {
    race: labelOf(races, character.race),
    class: labelOf(classes, character.class),
    hair_style: labelOf(hairStyles, character.hair),
    height_cm: character.height,
    cosmetics: Object.fromEntries(
      cosmetics.map((item) => [cosmeticKey(item), character.cosmetics[item.value]])
    ),
    attributes: { ...character.attributes },
    name: character.name,
    server: labelOf(servers, character.server),
    points_left: pointsLeft(character),
    problems: problems(character),
  }
}

type Patch = {
  race?: string
  class?: string
  hair_style?: string
  height_cm?: number
  cosmetics?: Record<string, boolean>
  attributes?: Record<string, number>
  name?: string
  server?: string
}

// Turns the agent's input into a change to the draft, or says what was wrong.
function toChange(current: Character, input: Patch) {
  const change: Partial<Character> = {}
  const errors: string[] = []
  const pick = (
    field: "race" | "class" | "hair" | "server",
    list: Option[],
    text: string | undefined,
    name: string
  ) => {
    if (text === undefined) {
      return
    }
    const value = find(list, text)
    if (value) {
      change[field] = value
    } else {
      errors.push(`Unknown ${name} "${text}". Choose one of: ${labels(list).join(", ")}.`)
    }
  }
  pick("race", races, input.race, "race")
  pick("class", classes, input.class, "class")
  pick("hair", hairStyles, input.hair_style, "hair style")
  pick("server", servers, input.server, "server")
  if (input.height_cm !== undefined) {
    change.height = input.height_cm
  }
  if (input.name !== undefined) {
    change.name = input.name.trim()
  }
  if (input.cosmetics) {
    change.cosmetics = { ...current.cosmetics }
    for (const item of cosmetics) {
      const on = input.cosmetics[cosmeticKey(item)]
      if (typeof on === "boolean") {
        change.cosmetics[item.value] = on
      }
    }
  }
  if (input.attributes) {
    change.attributes = { ...current.attributes }
    for (const item of attributes) {
      const points = input.attributes[attributeKey(item)]
      if (typeof points === "number") {
        change.attributes[item.value] = points
      }
    }
  }
  return { change, errors }
}

const answer = (value: unknown) => JSON.stringify(value)

function connectTools(api: CharacterApi) {
  // One line of feature detection. Without WebMCP the page works unchanged.
  // It is document.modelContext (navigator.modelContext was removed in Chrome 152).
  const modelContext = (document as unknown as { modelContext?: any }).modelContext
  if (typeof modelContext?.registerTool !== "function") {
    return
  }

  // Abort this controller to unregister every tool at once.
  const controller = new AbortController()
  const options = { signal: controller.signal }
  let created: string | null = null

  // Read tools. readOnlyHint tells the agent they change nothing.
  modelContext.registerTool(
    {
      name: "get_character_options",
      description:
        "List every choice the character creator offers (races, classes, hair styles, servers, cosmetics) and its rules.",
      inputSchema: { type: "object", properties: {} },
      annotations: { readOnlyHint: true },
      execute: () =>
        answer({
          races: labels(races),
          classes: labels(classes),
          hair_styles: labels(hairStyles),
          servers: labels(servers),
          cosmetics: cosmetics.map(cosmeticKey),
          height_cm: height,
          attributes: {
            names: attributes.map(attributeKey),
            each: attribute,
            must_total: pointBudget,
          },
          name: { min_length: 3 },
        }),
    },
    options
  )

  modelContext.registerTool(
    {
      name: "get_character",
      description:
        "Read the character draft as it is now, with points left to spend and anything that still blocks creating it.",
      inputSchema: { type: "object", properties: {} },
      annotations: { readOnlyHint: true },
      execute: () => answer(describe(api.get())),
    },
    options
  )

  // The write tool. Any part of the character, in one call.
  modelContext.registerTool(
    {
      name: "update_character",
      description:
        "Change any part of the character draft in one call. Send only the fields to change. Returns the whole draft and any problems left.",
      inputSchema: {
        type: "object",
        properties: {
          race: { type: "string", enum: labels(races) },
          class: { type: "string", enum: labels(classes) },
          hair_style: { type: "string", enum: labels(hairStyles) },
          height_cm: { type: "integer", minimum: height.min, maximum: height.max },
          cosmetics: {
            type: "object",
            description: "true turns a cosmetic on, false turns it off.",
            properties: Object.fromEntries(
              cosmetics.map((item) => [cosmeticKey(item), { type: "boolean" }])
            ),
          },
          attributes: {
            type: "object",
            description: `Points per attribute, ${attribute.min} to ${attribute.max} each. All four must add up to exactly ${pointBudget}.`,
            properties: Object.fromEntries(
              attributes.map((item) => [
                attributeKey(item),
                { type: "integer", minimum: attribute.min, maximum: attribute.max },
              ])
            ),
          },
          name: { type: "string", description: "Character name, at least 3 characters." },
          server: { type: "string", enum: labels(servers) },
        },
      },
      execute: (input: Patch) => {
        const { change, errors } = toChange(api.get(), input ?? {})
        if (errors.length) {
          // Nothing is applied when part of the input is wrong.
          return answer({ error: errors.join(" "), character: describe(api.get()) })
        }
        return answer({ updated: true, character: describe(api.update(change)) })
      },
    },
    options
  )

  // The step that can't be undone. consequentialHint lets the browser ask the
  // person first.
  modelContext.registerTool(
    {
      name: "create_character",
      description:
        "Create the character from the current draft. This can't be undone: race and class are permanent. Fails with the list of problems if the draft isn't valid.",
      inputSchema: { type: "object", properties: {} },
      annotations: { consequentialHint: true },
      execute: () => {
        const character = api.get()
        const found = problems(character)
        if (found.length) {
          return answer({ error: `Not created. ${found.join(" ")}` })
        }
        const identity = answer(character)
        if (created === identity) {
          return answer({ error: "This character was already created. Nothing was done." })
        }
        api.create()
        created = identity
        return answer({
          created: true,
          message: `${character.name} (${labelOf(races, character.race)} ${labelOf(classes, character.class)}) was created on ${labelOf(servers, character.server)}.`,
        })
      },
    },
    options
  )

  return () => controller.abort()
}

export { connectTools }
