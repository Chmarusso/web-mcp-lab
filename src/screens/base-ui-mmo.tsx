import { AlertDialog } from "@base-ui/react/alert-dialog"
import { Button } from "@base-ui/react/button"
import { Field } from "@base-ui/react/field"
import { NumberField } from "@base-ui/react/number-field"
import { Radio } from "@base-ui/react/radio"
import { RadioGroup } from "@base-ui/react/radio-group"
import { Select } from "@base-ui/react/select"
import { Slider } from "@base-ui/react/slider"
import { Switch } from "@base-ui/react/switch"
import * as React from "react"
import { flushSync } from "react-dom"
import { createRoot } from "react-dom/client"
import {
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
  races,
  save,
  servers,
  steps,
  summary,
} from "../mmo"
import { HeroCard, StepRail } from "../mmo-decor"
import "../mmo.css"

type Option = { value: string; label: string }

function Choice({
  label,
  items,
  value,
  onChange,
}: {
  label: string
  items: Option[]
  value: string
  onChange: (value: string) => void
}) {
  return (
    <Select.Root
      items={items}
      value={value}
      onValueChange={(next) => onChange(next as string)}
    >
      <div className="field">
        <Select.Label>{label}</Select.Label>
        <Select.Trigger className="trigger">
          <Select.Value />
        </Select.Trigger>
      </div>
      <Select.Portal>
        <Select.Positioner sideOffset={4} alignItemWithTrigger={false}>
          <Select.Popup className="popup">
            {items.map((item) => (
              <Select.Item key={item.value} value={item.value} className="item">
                <Select.ItemText>{item.label}</Select.ItemText>
              </Select.Item>
            ))}
          </Select.Popup>
        </Select.Positioner>
      </Select.Portal>
    </Select.Root>
  )
}

function Screen({
  connect,
}: {
  connect?: (api: CharacterApi) => (() => void) | void
}) {
  const [character, setCharacter] = React.useState(initialCharacter)
  const [step, setStep] = React.useState(0)
  const [error, setError] = React.useState("")
  const [confirming, setConfirming] = React.useState(false)
  const [notice, setNotice] = React.useState("")
  const live = React.useRef(character)
  live.current = character
  // The draft that was saved last, so neither a second click nor an agent
  // saves the same character twice.
  const createdRef = React.useRef<string | null>(null)
  const [createdId, setCreatedId] = React.useState<string | null>(null)
  const created = createdId === JSON.stringify(character)

  // The one way to create, for the dialog's button and for any tool. flushSync
  // renders the result before it returns, so a tool answers only once the
  // person can see what happened.
  const create = React.useCallback(() => {
    const draft = live.current
    const identity = JSON.stringify(draft)
    if (createdRef.current === identity) {
      return false
    }
    save(draft)
    createdRef.current = identity
    flushSync(() => {
      setCreatedId(identity)
      setError("")
      setStep(steps.length - 1)
      setNotice(`${draft.name} was created on ${labelOf(servers, draft.server)}.`)
    })
    return true
  }, [])

  React.useEffect(
    () =>
      connect?.({
        get: () => live.current,
        update: (patch) => {
          live.current = { ...live.current, ...patch }
          flushSync(() => setCharacter(live.current))
          return live.current
        },
        create,
      }),
    [connect, create]
  )
  const update = (patch: Partial<Character>) =>
    setCharacter((current) => ({ ...current, ...patch }))
  const left = pointsLeft(character)

  const next = () => {
    if (step === 2 && left !== 0) {
      setError(`Spend exactly ${pointBudget} points. Points left: ${left}.`)
      return
    }
    if (step === 3 && character.name.trim().length < 3) {
      setError("The name needs at least 3 characters.")
      return
    }
    setError("")
    setStep(step + 1)
  }

  return (
    <main className="screen mmo">
      <h1>Create your character</h1>
      <p className="step-label">
        Step {step + 1} of {steps.length}: {steps[step]}
      </p>
      <StepRail step={step} />
      <HeroCard character={character} />

      {step === 0 && (
        <>
          <div className="field">
            <span id="race-label">Race</span>
            <RadioGroup
              className="race-grid"
              aria-labelledby="race-label"
              value={character.race}
              onValueChange={(race) => update({ race: race as string })}
            >
              {races.map((item) => (
                <label key={item.value} className="choice">
                  <Radio.Root value={item.value} className="radio">
                    <Radio.Indicator className="radio-dot" />
                  </Radio.Root>
                  {item.label}
                </label>
              ))}
            </RadioGroup>
          </div>
          <Choice
            label="Class"
            items={classes}
            value={character.class}
            onChange={(value) => update({ class: value })}
          />
        </>
      )}

      {step === 1 && (
        <>
          <Choice
            label="Hair style"
            items={hairStyles}
            value={character.hair}
            onChange={(hair) => update({ hair })}
          />
          <div className="field">
            <span>Height (cm)</span>
            <Slider.Root
              min={height.min}
              max={height.max}
              value={character.height}
              onValueChange={(value) => update({ height: value as number })}
            >
              <Slider.Value />
              <Slider.Control className="slider">
                <Slider.Track className="slider-track">
                  <Slider.Indicator className="slider-indicator" />
                  <Slider.Thumb
                    className="slider-thumb"
                    getAriaLabel={() => "Height"}
                  />
                </Slider.Track>
              </Slider.Control>
            </Slider.Root>
          </div>
          {cosmetics.map((item) => (
            <label key={item.value} className="choice">
              <Switch.Root
                className="switch"
                checked={character.cosmetics[item.value]}
                onCheckedChange={(on) =>
                  update({
                    cosmetics: { ...character.cosmetics, [item.value]: on },
                  })
                }
              >
                <Switch.Thumb className="switch-thumb" />
              </Switch.Root>
              {item.label}
            </label>
          ))}
        </>
      )}

      {step === 2 && (
        <>
          <p className="points">
            Points left: {left} of {pointBudget}
          </p>
          <div className="attributes">
            {attributes.map((item) => (
              <Field.Root key={item.value} className="field">
                <Field.Label>{item.label}</Field.Label>
                <NumberField.Root
                  min={attribute.min}
                  max={attribute.max}
                  value={character.attributes[item.value]}
                  onValueChange={(value) =>
                    update({
                      attributes: {
                        ...character.attributes,
                        [item.value]: value ?? attribute.min,
                      },
                    })
                  }
                >
                  <NumberField.Group className="row">
                    <NumberField.Decrement
                      className="button"
                      aria-label={`Decrease ${item.label}`}
                    >
                      −
                    </NumberField.Decrement>
                    <NumberField.Input />
                    <NumberField.Increment
                      className="button"
                      aria-label={`Increase ${item.label}`}
                    >
                      +
                    </NumberField.Increment>
                  </NumberField.Group>
                </NumberField.Root>
              </Field.Root>
            ))}
          </div>
        </>
      )}

      {step === 3 && (
        <>
          <Field.Root className="field">
            <Field.Label>Character name</Field.Label>
            <Field.Control
              value={character.name}
              onValueChange={(name) => update({ name })}
            />
          </Field.Root>
          <Choice
            label="Server"
            items={servers}
            value={character.server}
            onChange={(server) => update({ server })}
          />
        </>
      )}

      {step === 4 && (
        <dl className="summary">
          {summary(character).map(([term, value]) => (
            <React.Fragment key={term}>
              <dt>{term}</dt>
              <dd>{value}</dd>
            </React.Fragment>
          ))}
        </dl>
      )}

      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}

      <div className="row actions">
        {step > 0 && (
          <Button className="button" onClick={() => setStep(step - 1)}>
            Back
          </Button>
        )}
        {step < steps.length - 1 ? (
          <Button className="button" onClick={next}>
            Next
          </Button>
        ) : (
          <Button
            className="button"
            disabled={created}
            onClick={() => setConfirming(true)}
          >
            {created ? "Character created" : "Create character"}
          </Button>
        )}
      </div>

      <AlertDialog.Root open={confirming} onOpenChange={setConfirming}>
        <AlertDialog.Portal>
          <AlertDialog.Backdrop className="backdrop" />
          <AlertDialog.Popup className="dialog">
            <AlertDialog.Title>
              Create {character.name} on {labelOf(servers, character.server)}?
            </AlertDialog.Title>
            <AlertDialog.Description>
              You can't change race or class later.
            </AlertDialog.Description>
            <div className="row">
              <AlertDialog.Close className="button">Cancel</AlertDialog.Close>
              <AlertDialog.Close
                className="button"
                onClick={create}
              >
                Yes, create
              </AlertDialog.Close>
            </div>
          </AlertDialog.Popup>
        </AlertDialog.Portal>
      </AlertDialog.Root>
    </main>
  )
}

function mount(root: HTMLElement, connect?: Parameters<typeof Screen>[0]["connect"]) {
  createRoot(root).render(<Screen connect={connect} />)
}

export { mount }
