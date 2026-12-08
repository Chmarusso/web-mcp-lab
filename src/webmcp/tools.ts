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

const fields = [
  "race",
  "class",
  "hair_style",
  "height_cm",
  "cosmetics",
  "attributes",
  "name",
  "server",
]

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

// Turns the agent's input into a change to the draft, or says what was wrong.
// Anything it doesn't understand is an error, never silently dropped: an
// agent that sent "Strength" must not be told its change worked.
function toChange(current: Character, input: unknown) {
  const change: Partial<Character> = {}
  const errors: string[] = []
  if (!isRecord(input)) {
    return { change, errors: ["Send an object with the fields to change."] }
  }
  for (const field of Object.keys(input)) {
    if (!fields.includes(field)) {
      errors.push(`Unknown field "${field}". Fields: ${fields.join(", ")}.`)
    }
  }
  const pick = (
    field: "race" | "class" | "hair" | "server",
    list: Option[],
    text: unknown,
    name: string
  ) => {
    if (text === undefined) {
      return
    }
    const value = typeof text === "string" ? find(list, text) : undefined
    if (value) {
      change[field] = value
    } else {
      errors.push(`Unknown ${name} ${JSON.stringify(text)}. Choose one of: ${labels(list).join(", ")}.`)
    }
  }
  pick("race", races, input.race, "race")
  pick("class", classes, input.class, "class")
  pick("hair", hairStyles, input.hair_style, "hair style")
  pick("server", servers, input.server, "server")
  if (input.height_cm !== undefined) {
    if (Number.isInteger(input.height_cm)) {
      change.height = Number(input.height_cm)
    } else {
      errors.push(`height_cm must be a whole number from ${height.min} to ${height.max}.`)
    }
  }
  if (input.name !== undefined) {
    if (typeof input.name === "string") {
      change.name = input.name.trim()
    } else {
      errors.push("name must be text.")
    }
  }
  if (input.cosmetics !== undefined) {
    change.cosmetics = { ...current.cosmetics }
    const names = cosmetics.map(cosmeticKey).join(", ")
    for (const [name, on] of Object.entries(isRecord(input.cosmetics) ? input.cosmetics : {})) {
      // "glowing_eyes", "Glowing eyes" and "glowing-eyes" all find the same one.
      const item = cosmetics.find((entry) => entry.value === key(name))
      if (!item) {
        errors.push(`Unknown cosmetic "${name}". Use: ${names}.`)
      } else if (typeof on !== "boolean") {
        errors.push(`Cosmetic "${name}" takes true or false.`)
      } else {
        change.cosmetics[item.value] = on
      }
    }
    if (!isRecord(input.cosmetics)) {
      errors.push(`cosmetics must be an object like {"${cosmeticKey(cosmetics[0])}": true}.`)
    }
  }
  if (input.attributes !== undefined) {
    change.attributes = { ...current.attributes }
    const names = attributes.map(attributeKey).join(", ")
    for (const [name, points] of Object.entries(isRecord(input.attributes) ? input.attributes : {})) {
      const item = attributes.find((entry) => entry.value === key(name))
      if (!item) {
        errors.push(`Unknown attribute "${name}". Use: ${names}.`)
      } else if (!Number.isInteger(points)) {
        errors.push(`Attribute "${name}" takes a whole number from ${attribute.min} to ${attribute.max}.`)
      } else {
        change.attributes[item.value] = Number(points)
      }
    }
    if (!isRecord(input.attributes)) {
      errors.push(`attributes must be an object like {"${attributeKey(attributes[0])}": 5}.`)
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
            additionalProperties: false,
            description: "true turns a cosmetic on, false turns it off.",
            properties: Object.fromEntries(
              cosmetics.map((item) => [cosmeticKey(item), { type: "boolean" }])
            ),
          },
          attributes: {
            type: "object",
            additionalProperties: false,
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
        additionalProperties: false,
      },
      execute: (input: unknown) => {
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
        // The screen refuses a draft that was already created, whether a
        // person pressed the button or an agent called this tool.
        if (!api.create()) {
          return answer({ error: "This character was already created. Nothing was done." })
        }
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
