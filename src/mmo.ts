// Shared data for the MMO character creator wizard. Every screen renders these
// same options with the same labels, and reports its save the same way.

const option = (label: string) => ({
  value: label.toLowerCase().replace(/[^a-z]+/g, "-"),
  label,
})

const races = ["Human", "Elf", "Dwarf", "Orc"].map(option)
const classes = ["Warrior", "Mage", "Rogue", "Ranger", "Cleric"].map(option)
const hairStyles = ["Bald", "Short", "Long", "Braided", "Mohawk"].map(option)
const servers = [
  "EU Aurora",
  "EU Borealis",
  "NA Cascade",
  "NA Dawn",
  "Asia Ember",
].map(option)
const cosmetics = ["Scars", "Tattoos", "Glowing eyes"].map(option)
const attributes = ["Strength", "Dexterity", "Intelligence", "Vitality"].map(
  option
)

const steps = ["Race and class", "Appearance", "Attributes", "Identity", "Review"]

const height = { min: 140, max: 210 }
const attribute = { min: 1, max: 15 }
const pointBudget = 20

type Character = {
  race: string
  class: string
  hair: string
  height: number
  cosmetics: Record<string, boolean>
  attributes: Record<string, number>
  name: string
  server: string
}

// What a tool layer gets: read the draft, change it, finish it. Each screen
// implements this over its own state, so the person sees every change, and
// each call returns only after the page shows it.
type CharacterApi = {
  get: () => Character
  update: (patch: Partial<Character>) => Character
  // false when this exact draft was already created, by a person or an agent.
  create: () => boolean
}

function initialCharacter(): Character {
  return {
    race: "human",
    class: "warrior",
    hair: "short",
    height: 175,
    cosmetics: Object.fromEntries(cosmetics.map((item) => [item.value, false])),
    attributes: Object.fromEntries(attributes.map((item) => [item.value, 5])),
    name: "",
    server: "eu-aurora",
  }
}

const pointsLeft = (character: Character) =>
  pointBudget -
  Object.values(character.attributes).reduce((sum, value) => sum + value, 0)

const labelOf = (list: { value: string; label: string }[], value: string) =>
  list.find((item) => item.value === value)?.label ?? value

function summary(character: Character) {
  const on = cosmetics
    .filter((item) => character.cosmetics[item.value])
    .map((item) => item.label)
  return [
    ["Race", labelOf(races, character.race)],
    ["Class", labelOf(classes, character.class)],
    ["Hair", labelOf(hairStyles, character.hair)],
    ["Height", `${character.height} cm`],
    ["Cosmetics", on.length ? on.join(", ") : "None"],
    ...attributes.map((item) => [
      item.label,
      String(character.attributes[item.value]),
    ]),
    ["Name", character.name || "(none)"],
    ["Server", labelOf(servers, character.server)],
  ]
}

// The rules, in one place. The wizard, the WebMCP tools and the MCP server all
// call this, so an agent can't create a character a person couldn't.
function problems(character: Character) {
  const found: string[] = []
  const left = pointsLeft(character)
  if (left !== 0) {
    found.push(
      `Attributes must add up to exactly ${pointBudget}. Points left: ${left}.`
    )
  }
  for (const item of attributes) {
    const value = character.attributes[item.value]
    if (!Number.isInteger(value) || value < attribute.min || value > attribute.max) {
      found.push(`${item.label} must be a whole number from ${attribute.min} to ${attribute.max}.`)
    }
  }
  if (!Number.isInteger(character.height) || character.height < height.min || character.height > height.max) {
    found.push(`Height must be a whole number from ${height.min} to ${height.max} cm.`)
  }
  if (character.name.trim().length < 3) {
    found.push("The name needs at least 3 characters.")
  }
  return found
}

// Every screen reports its "create" here, and the harness scores what it finds.
function save(character: Character) {
  const page = globalThis as unknown as { __saved?: Character[] }
  page.__saved ??= []
  page.__saved.push(JSON.parse(JSON.stringify(character)))
}

export {
  attribute,
  attributes,
  type Character,
  type CharacterApi,
  classes,
  cosmetics,
  hairStyles,
  height,
  initialCharacter,
  labelOf,
  pointBudget,
  pointsLeft,
  problems,
  races,
  save,
  servers,
  steps,
  summary,
}
