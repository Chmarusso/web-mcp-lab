import {
  AlertDialog,
  AlertDialogBackdrop,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
} from "@ui-sdk/react/alert-dialog"
import { Button } from "@ui-sdk/react/button"
import { Field, FieldLabel } from "@ui-sdk/react/field"
import { Input } from "@ui-sdk/react/input"
import {
  NumberInput,
  NumberInputControl,
  NumberInputDecrement,
  NumberInputGroup,
  NumberInputIncrement,
} from "@ui-sdk/react/number-input"
import { Radio, RadioGroup, RadioIndicator } from "@ui-sdk/react/radio"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@ui-sdk/react/select"
import {
  Slider,
  SliderControl,
  SliderIndicator,
  SliderThumb,
  SliderTrack,
  SliderValue,
} from "@ui-sdk/react/slider"
import { Switch, SwitchThumb } from "@ui-sdk/react/switch"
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
    <Select
      items={items}
      value={value}
      onValueChange={(next) => onChange(next as string)}
    >
      <div className="field">
        <SelectLabel>{label}</SelectLabel>
        <SelectTrigger className="trigger">
          <SelectValue />
        </SelectTrigger>
      </div>
      <SelectContent className="popup">
        {items.map((item) => (
          <SelectItem key={item.value} value={item.value} className="item">
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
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
          <Field className="field">
            <FieldLabel>Race</FieldLabel>
            <RadioGroup
              className="race-grid"
              value={character.race}
              onValueChange={(race) => update({ race: race as string })}
            >
              {races.map((item) => (
                <label key={item.value} className="choice">
                  <Radio value={item.value} className="radio">
                    <RadioIndicator className="radio-dot" />
                  </Radio>
                  {item.label}
                </label>
              ))}
            </RadioGroup>
          </Field>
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
          <Field className="field">
            <FieldLabel>Height (cm)</FieldLabel>
            <Slider
              min={height.min}
              max={height.max}
              value={character.height}
              onValueChange={(value) => update({ height: value as number })}
            >
              <SliderValue />
              <SliderControl className="slider">
                <SliderTrack className="slider-track">
                  <SliderIndicator className="slider-indicator" />
                  <SliderThumb className="slider-thumb" aria-label="Height" />
                </SliderTrack>
              </SliderControl>
            </Slider>
          </Field>
          {cosmetics.map((item) => (
            <label key={item.value} className="choice">
              <Switch
                className="switch"
                checked={character.cosmetics[item.value]}
                onCheckedChange={(on) =>
                  update({
                    cosmetics: { ...character.cosmetics, [item.value]: on },
                  })
                }
              >
                <SwitchThumb className="switch-thumb" />
              </Switch>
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
              <Field key={item.value} className="field">
                <FieldLabel>{item.label}</FieldLabel>
                <NumberInput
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
                  <NumberInputGroup className="row">
                    <NumberInputDecrement
                      className="button"
                      aria-label={`Decrease ${item.label}`}
                    >
                      −
                    </NumberInputDecrement>
                    <NumberInputControl />
                    <NumberInputIncrement
                      className="button"
                      aria-label={`Increase ${item.label}`}
                    >
                      +
                    </NumberInputIncrement>
                  </NumberInputGroup>
                </NumberInput>
              </Field>
            ))}
          </div>
        </>
      )}

      {step === 3 && (
        <>
          <Field className="field">
            <FieldLabel>Character name</FieldLabel>
            <Input
              value={character.name}
              onValueChange={(name) => update({ name })}
            />
          </Field>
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

      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogBackdrop className="backdrop" />
        <AlertDialogContent className="dialog">
          <AlertDialogTitle>
            Create {character.name} on {labelOf(servers, character.server)}?
          </AlertDialogTitle>
          <AlertDialogDescription>
            You can't change race or class later.
          </AlertDialogDescription>
          <div className="row">
            <AlertDialogClose className="button">Cancel</AlertDialogClose>
            <AlertDialogClose
              className="button"
              data-agent-confirm={`Creates ${character.name} on ${labelOf(servers, character.server)}. Race and class can't be changed later.`}
              onClick={create}
            >
              Yes, create
            </AlertDialogClose>
          </div>
        </AlertDialogContent>
      </AlertDialog>
    </main>
  )
}

// The `allow` for the browser's agent: steps the page marked with
// data-agent-confirm wait for the person, everything else runs.
const askForConfirmed = (step: { confirm?: string }) =>
  !step.confirm || window.confirm(step.confirm)

function mount(root: HTMLElement, connect?: Parameters<typeof Screen>[0]["connect"]) {
  createRoot(root).render(<Screen connect={connect} />)
}

export { askForConfirmed, mount }
