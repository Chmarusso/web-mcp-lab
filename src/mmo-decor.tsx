// Decorative parts of the MMO screens. Everything here is aria-hidden, so the
// accessibility tree and the agent snapshot stay exactly as before: the look
// changes, the benchmark doesn't.
import { type Character, labelOf, classes, races, steps } from "./mmo"

// The harness loads screens with &plain so decoration doesn't add text to the
// browser tools' accessibility snapshots (Playwright lists aria-hidden nodes).
const showDecor = !new URLSearchParams(location.search).has("plain")

const raceGlyph: Record<string, string> = {
  human: "♔",
  elf: "❦",
  dwarf: "⚒",
  orc: "☠",
}
const classGlyph: Record<string, string> = {
  warrior: "⚔",
  mage: "✦",
  rogue: "☾",
  ranger: "➶",
  cleric: "✚",
}

function StepRail({ step }: { step: number }) {
  if (!showDecor) return null
  return (
    <ol className="rail" aria-hidden="true">
      {steps.map((name, index) => (
        <li
          key={name}
          className="rail-step"
          data-state={
            index < step ? "done" : index === step ? "current" : "todo"
          }
        >
          <span className="rail-node">{index < step ? "◆" : index + 1}</span>
          <span className="rail-name">{name}</span>
        </li>
      ))}
    </ol>
  )
}

function HeroCard({ character }: { character: Character }) {
  if (!showDecor) return null
  const power = Object.values(character.attributes).reduce((a, b) => a + b, 0)
  return (
    <div className="hero" aria-hidden="true">
      <div
        className="hero-sigil"
        data-glow={character.cosmetics["glowing-eyes"] ? "" : undefined}
      >
        <span>{raceGlyph[character.race] ?? "?"}</span>
      </div>
      <div className="hero-text">
        <div className="hero-name">{character.name || "Unnamed hero"}</div>
        <div className="hero-sub">
          {classGlyph[character.class]} {labelOf(races, character.race)}{" "}
          {labelOf(classes, character.class)} · Lv 1
        </div>
        <div className="hero-bars">
          <i
            style={{ width: `${(character.attributes.strength / 15) * 100}%` }}
          />
          <i
            style={{ width: `${(character.attributes.dexterity / 15) * 100}%` }}
          />
          <i
            style={{
              width: `${(character.attributes.intelligence / 15) * 100}%`,
            }}
          />
          <i
            style={{ width: `${(character.attributes.vitality / 15) * 100}%` }}
          />
        </div>
      </div>
      <div className="hero-power">
        <b>{power * 10 + character.height}</b>
        <small>Power</small>
      </div>
    </div>
  )
}

export { HeroCard, StepRail }
