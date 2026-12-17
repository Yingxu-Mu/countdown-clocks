// One project card.
//
// The front is the dial: countdown or stopwatch. The button in the middle of
// the ring pauses and resumes. Under the digits, one row holds the mode swap,
// the focus checkbox, the continuous checkbox, and reset. Stats sits at the top right and turns the
// card over. The mode swap is animated
// here and applied immediately in `onFlip`, so the digits leave the previous
// face's time at once instead of holding it for the length of the animation.
// The stats button turns the card over to the kept-time page.
//
// Turning the card does not pause the clock and does not count as a mode
// swap. `turned` is local UI state and is not saved.
//
// The ring and the digits share one number from `displayClock`. On the
// stopwatch the ring's lap is the countdown's `durationMs` and wraps; the
// digits show the total elapsed and are not editable, so after Reset they
// read 00:00:00 while the ring starts empty. Countdown digits are typed in
// place. The play button stays in the middle of the ring.

import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type FocusEvent as ReactFocusEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import type { Clock, ClockKind } from '../types'
import { MAX_DURATION_MS, displayClock, formatClock } from '../time'
import { ClockBack, ClockTitle, ContinuousToggle, FocusToggle, TurnButton } from './ClockBack'
import { ClockIcon } from './ClockIcon'
import { IconChooser } from './IconChooser'

// The SVG ring is 120px. The CSS face is 148px and always holds the ring
// and the play button.
const SIZE = 120
const STROKE = 8
const RADIUS = (SIZE - STROKE) / 2
const CIRCUMFERENCE = 2 * Math.PI * RADIUS
const CENTER = SIZE / 2

type ClockCardProps = {
  clock: Clock
  now: number
  onPause: () => void
  onResume: () => void
  onReset: () => void
  onIconChange: (icon: string) => void
  onTitleChange: (label: string) => void
  onTimeChange: (totalSeconds: number) => void
  onFlip: () => void
  onKind: (kind: ClockKind) => void
  onFocus: (focus: boolean) => void
  onContinuous: (continuous: boolean) => void
  onArchive: () => void
  onDelete: () => void
  dragging: boolean
  dragStyle?: CSSProperties
  onReorderPointerDown: (event: ReactPointerEvent<HTMLButtonElement>) => void
  onReorderPointerMove: (event: ReactPointerEvent<HTMLButtonElement>) => void
  onReorderPointerUp: (event: ReactPointerEvent<HTMLButtonElement>) => void
  onReorderKeyDown: (event: ReactKeyboardEvent<HTMLButtonElement>) => void
}

export function ClockCard({
  clock,
  now,
  onPause,
  onResume,
  onReset,
  onIconChange,
  onTitleChange,
  onTimeChange,
  onFlip,
  onKind,
  onFocus,
  onContinuous,
  onArchive,
  onDelete,
  dragging,
  dragStyle,
  onReorderPointerDown,
  onReorderPointerMove,
  onReorderPointerUp,
  onReorderKeyDown,
}: ClockCardProps) {
  const [editingIcon, setEditingIcon] = useState(false)
  // Which countdown digit is being typed. `draft` freezes all three parts for
  // that visit so a running clock does not change the other digits mid-entry.
  // `partial` is the raw digits of the focused part before the entry is done.
  const [focused, setFocused] = useState<TimePart | null>(null)
  const [partial, setPartial] = useState<string | null>(null)
  const [draft, setDraft] = useState<SplitTime | null>(null)
  // `seenMode` lets us notice a countdown/stopwatch swap during render and
  // drop an in-progress entry before paint.
  const [seenMode, setSeenMode] = useState(clock.mode)
  const countingUp = clock.mode === 'up'
  if (clock.mode !== seenMode) {
    setSeenMode(clock.mode)
    setFocused(null)
    setPartial(null)
    setDraft(null)
  }
  const editorRef = useRef<HTMLDivElement>(null)
  // Card-turn state. `settled` means the animation finished and the hidden face
  // can ignore pointer events. The front stays in normal flow (visibility
  // hidden when settled) so the card keeps the face height; the back is
  // position:absolute and must not be switched to in-flow.
  const [turned, setTurned] = useState(false)
  const [settled, setSettled] = useState(false)
  const [turning, setTurning] = useState(false)
  const facesRef = useRef<HTMLDivElement>(null)
  const hintRef = useRef<HTMLDivElement>(null)
  const hintTimer = useRef<number | null>(null)
  const [flipPhase, setFlipPhase] = useState<'out' | 'in' | null>(null)
  const flipTimers = useRef<number[]>([])
  // A new Unbroken success is held until this card is turned to the Unbroken
  // tab. The ref starts at the stored total so a reload does not celebrate.
  const seenSuccesses = useRef(clock.successes)
  const [cheer, setCheer] = useState<{ sessions: number; percent: number } | null>(null)
  useEffect(() => {
    if (clock.successes > seenSuccesses.current) {
      const attempts = clock.successes + clock.failures
      setCheer({
        sessions: clock.successes,
        percent: attempts === 0 ? 100 : Math.round((clock.successes / attempts) * 100),
      })
    }
    seenSuccesses.current = clock.successes
  }, [clock.failures, clock.successes])

  useEffect(() => {
    return () => {
      for (const id of flipTimers.current) window.clearTimeout(id)
      if (hintTimer.current != null) window.clearTimeout(hintTimer.current)
    }
  }, [])

  // The hint waits until the pointer has rested. Movement starts the wait
  // over, and the label pops in below that resting spot.
  function clearHintTimer() {
    if (hintTimer.current == null) return
    window.clearTimeout(hintTimer.current)
    hintTimer.current = null
  }

  function hideHint() {
    clearHintTimer()
    if (hintRef.current) hintRef.current.hidden = true
  }

  function scheduleHint(button: HTMLElement, x: number, y: number) {
    clearHintTimer()
    const text = button.dataset.hint
    if (!text) return
    const belowButton = button.getBoundingClientRect().bottom + 4
    const top = Math.max(y + 16, belowButton)
    hintTimer.current = window.setTimeout(() => {
      hintTimer.current = null
      placeHint(hintRef.current, text, x, top)
    }, 500)
  }

  function moveHint(event: ReactMouseEvent<HTMLElement>) {
    const button = event.target instanceof Element ? event.target.closest('button[data-hint]') : null
    if (!(button instanceof HTMLElement) || !button.dataset.hint) {
      hideHint()
      return
    }
    if (hintRef.current && !hintRef.current.hidden && hintRef.current.textContent === button.dataset.hint) return
    if (hintRef.current) hintRef.current.hidden = true
    scheduleHint(button, event.clientX, event.clientY)
  }

  function focusHint(event: ReactFocusEvent<HTMLElement>) {
    const button = event.target instanceof Element ? event.target.closest('button[data-hint]') : null
    if (!(button instanceof HTMLElement)) return
    const rect = button.getBoundingClientRect()
    scheduleHint(button, rect.left + rect.width / 2, rect.bottom)
  }

  // Disable the transition, snap to the start of the turn, then turn it back
  // on and set the destination on the next frame. Without the double
  // requestAnimationFrame the browser paints the destination immediately and
  // the turn has no animation. Reduced motion skips straight to the back.
  function showBack() {
    const faces = facesRef.current
    if (!faces || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setTurning(false)
      setTurned(true)
      setSettled(true)
      return
    }
    faces.style.transition = 'none'
    setSettled(false)
    setTurning(true)
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        faces.style.transition = ''
        setTurned(true)
      })
    })
  }

  function showFront() {
    const faces = facesRef.current
    if (!faces || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setTurning(false)
      setTurned(false)
      setSettled(false)
      return
    }
    faces.style.transition = 'none'
    setSettled(false)
    setTurning(true)
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        faces.style.transition = ''
        setTurned(false)
      })
    })
  }

  // Apply the mode change before the ring animation. Waiting until the "out"
  // animation finished left the countdown digits on screen while the user
  // already thought they were looking at the stopwatch, and a Reset in that
  // window reset the countdown instead of zeroing the stopwatch.
  function flipClock() {
    if (flipPhase) return
    onFlip()
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    for (const id of flipTimers.current) window.clearTimeout(id)
    flipTimers.current = []
    setFlipPhase('out')
    flipTimers.current.push(
      window.setTimeout(() => {
        setFlipPhase('in')
        flipTimers.current.push(window.setTimeout(() => setFlipPhase(null), 480))
      }, 380),
    )
  }
  const shownMs = displayClock(clock, now)
  // One stopwatch lap is the countdown length captured on this clock (at least
  // one second so the ratio cannot divide by zero). The countdown ring is that
  // same length, drawn as remaining / duration.
  const ringMs = countingUp ? Math.max(clock.durationMs, 1000) : clock.durationMs
  const ratio =
    ringMs === 0
      ? 0
      : countingUp
        ? (shownMs % ringMs) / ringMs
        : Math.min(1, Math.max(0, shownMs / ringMs))
  const urgent = !countingUp && clock.status === 'running' && shownMs > 0 && shownMs <= 10_000
  const capped = countingUp && shownMs >= MAX_DURATION_MS
  // Start vs Resume. A stopwatch at 0 is fresh. A countdown is fresh only when
  // it is still showing its full length.
  const fresh = countingUp ? shownMs === 0 : shownMs === clock.durationMs
  const runLabel = clock.status === 'running' ? 'Pause' : fresh ? 'Start' : 'Resume'
  const statusLabel = urgent ? 'Ending' : clock.status === 'running' ? 'Running' : clock.status === 'paused' ? 'Paused' : 'Done'
  // While a digit is focused, show the frozen draft. After a mode change in
  // this same render the draft is cleared, so the new face's live time shows.
  const shown = focused && draft && clock.mode === seenMode ? draft : splitTime(shownMs, countingUp)
  const finished = (!countingUp && clock.status === 'done') || capped

  function focusPart(part: TimePart) {
    setFocused(part)
    setPartial(null)
    setDraft((current) => current ?? splitTime(shownMs, false))
  }

  function blurPart(event: ReactFocusEvent<HTMLInputElement>) {
    const next = event.relatedTarget
    const group = event.currentTarget.closest('.time')
    if (next instanceof Node && group?.contains(next)) return
    setFocused(null)
    setPartial(null)
    setDraft(null)
  }

  // The first digit of a value that could still grow (typing "1" when 59 is
  // legal) waits for the next digit. A digit that cannot be a tens place
  // ("7" when the max is 59) commits immediately and selects for the next entry.
  function typePart(part: TimePart, raw: string, input: HTMLInputElement) {
    const max = part === 'hours' ? 99 : 59
    const typed = raw.replace(/\D/g, '').slice(0, 2)
    const base = draft ?? splitTime(shownMs, false)
    if (typed === '') {
      setFocused(part)
      setPartial('')
      setDraft(base)
      return
    }
    const next = Number(typed)
    if (next > max) return
    const parts = { ...base, [part]: next }
    setFocused(part)
    setDraft(parts)
    onTimeChange(parts.hours * 3600 + parts.minutes * 60 + parts.seconds)
    const done = typed.length >= 2 || next * 10 > max
    if (!done) {
      setPartial(typed)
      return
    }
    setPartial(null)
    requestAnimationFrame(() => input.select())
  }

  function keyPart(part: TimePart, event: ReactKeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') {
      event.currentTarget.blur()
      return
    }
    if (event.key === 'Enter') {
      event.preventDefault()
      setPartial(null)
      event.currentTarget.select()
      return
    }
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
    event.preventDefault()
    const max = part === 'hours' ? 99 : 59
    const base = draft ?? splitTime(shownMs, false)
    const current = partial != null && partial !== '' ? Number(partial) : base[part]
    const next = Math.min(max, Math.max(0, current + (event.key === 'ArrowUp' ? 1 : -1)))
    const parts = { ...base, [part]: next }
    setPartial(null)
    setDraft(parts)
    onTimeChange(parts.hours * 3600 + parts.minutes * 60 + parts.seconds)
    const input = event.currentTarget
    requestAnimationFrame(() => input.select())
  }

  function resetClock() {
    setFocused(null)
    setPartial(null)
    setDraft(null)
    onReset()
  }

  useEffect(() => {
    if (!editingIcon) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setEditingIcon(false)
    }
    const onPointer = (event: PointerEvent) => {
      if (event.target instanceof Node && editorRef.current?.contains(event.target)) return
      setEditingIcon(false)
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('pointerdown', onPointer)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('pointerdown', onPointer)
    }
  }, [editingIcon])

  return (
    <article
      className="card card-shell"
      data-dragging={dragging ? 'true' : 'false'}
      style={dragStyle}
      aria-label={
        turned
          ? `${clock.label}, kept time`
          : `${clock.label}, ${countingUp ? 'Counting up' : 'Counting down'}, ${statusLabel}, ${formatClock(shownMs, clock.mode)}`
      }
      onMouseOver={moveHint}
      onMouseMove={moveHint}
      onMouseLeave={hideHint}
      onFocus={focusHint}
      onBlur={hideHint}
      onPointerDown={hideHint}
    >
      <div className="card-scene">
        <div
          className="card-faces"
          data-turned={turned ? 'true' : 'false'}
          data-settled={settled ? 'true' : 'false'}
          data-turning={turning ? 'true' : 'false'}
          ref={facesRef}
          onTransitionEnd={(event) => {
            if (event.target !== facesRef.current || event.propertyName !== 'transform') return
            setTurning(false)
            if (turned) setSettled(true)
          }}
        >
          <div
            className="card card-face card-front"
            data-status={clock.status}
            data-mode={clock.mode}
            data-urgent={urgent ? 'true' : 'false'}
            inert={turned}
          >
      <div className="card-top">
        <button
          type="button"
          className="reorder"
          aria-label={`Reorder ${clock.label}`}
          title="Drag to reorder"
          onPointerDown={onReorderPointerDown}
          onPointerMove={onReorderPointerMove}
          onPointerUp={onReorderPointerUp}
          onPointerCancel={onReorderPointerUp}
          onKeyDown={onReorderKeyDown}
        >
          <span className="reorder-grip" aria-hidden="true" />
        </button>
        <div className="card-heading">
          <div className="icon-editor" ref={editorRef}>
            <button
              type="button"
              className="icon-edit"
              aria-expanded={editingIcon}
              aria-label={`Change icon for ${clock.label}`}
              onClick={() => setEditingIcon((open) => !open)}
            >
              <ClockIcon icon={clock.icon} className="card-icon" />
            </button>
            {editingIcon ? (
              <div className="icon-editor-panel" role="dialog" aria-label={`Icon for ${clock.label}`}>
                <IconChooser
                  icon={clock.icon}
                  showPreview={false}
                  onChange={(icon) => {
                    onIconChange(icon)
                    setEditingIcon(false)
                  }}
                />
              </div>
            ) : null}
          </div>
          <ClockTitle label={clock.label} onChange={onTitleChange} />
        </div>
        <button
          type="button"
          className="corner-action"
          aria-label={`Show kept time for ${clock.label}`}
          data-hint="Stats"
          onClick={showBack}
        >
          <DataIcon />
        </button>
      </div>

      <div className="clock-stage">
        <div className="clock-body" data-flip={flipPhase ?? undefined}>
          <div className="face">
            <svg viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden="true">
              <circle className="ring-track" cx={CENTER} cy={CENTER} r={RADIUS} strokeWidth={STROKE} />
              <circle
                className="ring-value"
                cx={CENTER}
                cy={CENTER}
                r={RADIUS}
                strokeWidth={STROKE}
                strokeLinecap={ratio > 0.02 && ratio < 0.985 ? 'round' : 'butt'}
                strokeDasharray={CIRCUMFERENCE}
                strokeDashoffset={CIRCUMFERENCE * (1 - ratio)}
                transform={`rotate(-90 ${CENTER} ${CENTER})`}
              />
            </svg>
            {finished ? null : (
              <button
                type="button"
                className="dial-run"
                data-running={clock.status === 'running' ? 'true' : 'false'}
                aria-label={`${runLabel} ${clock.label}`}
                onClick={clock.status === 'running' ? onPause : onResume}
              >
                {clock.status === 'running' ? <PauseIcon /> : <PlayIcon />}
              </button>
            )}
          </div>

          <div className="readout">
            <div className="time">
              {TIME_PARTS.map((part, index) => (
                <span key={part} className="time-group">
                  {index > 0 ? (
                    <span className="time-colon" aria-hidden="true">
                      :
                    </span>
                  ) : null}
                  {countingUp ? (
                    <span className="time-part">{String(shown[part]).padStart(2, '0')}</span>
                  ) : (
                    <input
                      className="time-part"
                      type="text"
                      inputMode="numeric"
                      autoComplete="off"
                      spellCheck={false}
                      aria-label={`${PART_LABEL[part]} for ${clock.label}`}
                      value={focused === part && partial != null ? partial : String(shown[part]).padStart(2, '0')}
                      onFocus={(event) => {
                        focusPart(part)
                        const input = event.currentTarget
                        requestAnimationFrame(() => input.select())
                      }}
                      onBlur={blurPart}
                      onChange={(event) => typePart(part, event.target.value, event.currentTarget)}
                      onKeyDown={(event) => keyPart(part, event)}
                    />
                  )}
                </span>
              ))}
            </div>
            <p className="status">
              <span className="dot" aria-hidden="true" />
              {statusLabel}
            </p>
            <p className="length">{countingUp ? 'Stopwatch' : 'Countdown'}</p>
          </div>
        </div>
      </div>

      <div className="actions dial-actions">
        <TurnButton
          label={countingUp ? `Count down for ${clock.label}` : `Count up for ${clock.label}`}
          hint={countingUp ? 'Countdown' : 'Stopwatch'}
          onClick={flipClock}
        />
        <FocusToggle label={clock.label} pressed={clock.focus} onChange={onFocus} />
        <ContinuousToggle label={clock.label} pressed={clock.continuous} onChange={onContinuous} />
        <button
          type="button"
          className={finished ? 'btn btn-primary' : 'btn btn-secondary'}
          aria-label={`Reset ${clock.label}`}
          data-hint="Reset"
          onClick={resetClock}
        >
          <ResetIcon />
        </button>
      </div>
          </div>
          <div inert={turned ? undefined : true}>
            <ClockBack
              clock={clock}
              now={now}
              onKind={onKind}
              onTurn={showFront}
              onArchive={onArchive}
              onDelete={onDelete}
              onTitleChange={onTitleChange}
              cheer={turned && clock.kind === 'continuous' ? cheer : null}
              onCheerDone={() => setCheer(null)}
            />
          </div>
        </div>
      </div>
      <div className="cursor-hint" ref={hintRef} hidden aria-hidden="true" />
    </article>
  )
}

function placeHint(hint: HTMLDivElement | null, text: string, x: number, y: number) {
  if (!hint) return
  hint.textContent = text
  hint.style.left = `${x}px`
  hint.style.top = `${y}px`
  hint.hidden = false
  const box = hint.getBoundingClientRect()
  const card = hint.closest('article')?.getBoundingClientRect()
  if (!card) return
  let shift = 0
  if (box.right > card.right - 8) shift = card.right - 8 - box.right
  if (box.left + shift < card.left + 8) shift = card.left + 8 - box.left
  if (shift) hint.style.left = `${x + shift}px`
}

type TimePart = 'hours' | 'minutes' | 'seconds'

type SplitTime = Record<TimePart, number>

const TIME_PARTS: readonly TimePart[] = ['hours', 'minutes', 'seconds']

const PART_LABEL: Record<TimePart, string> = {
  hours: 'Hours',
  minutes: 'Minutes',
  seconds: 'Seconds',
}

function DataIcon() {
  return (
    <svg className="data-icon" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="5.5" cy="7" r="1.35" fill="currentColor" />
      <circle cx="5.5" cy="12" r="1.35" fill="currentColor" />
      <circle cx="5.5" cy="17" r="1.35" fill="currentColor" />
      <path
        d="M9.5 7H19.5M9.5 12H19.5M9.5 17H19.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
    </svg>
  )
}

function ResetIcon() {
  return (
    <svg className="reset-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M7.4 7.6a6.4 6.4 0 1 1-1.6 5.6"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
      <path
        d="M7.4 4.2v4.2H11.6"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function PlayIcon() {
  return (
    <svg className="dial-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M10.2 4.2Q6.2 4.2 6.2 8.2V15.8Q6.2 19.8 10.2 19.8L16.6 15.2Q21.8 12 16.6 8.8Z"
        fill="currentColor"
      />
    </svg>
  )
}

function PauseIcon() {
  return (
    <svg className="dial-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M8.2 5.4v13.2M15.8 5.4v13.2"
        fill="none"
        stroke="currentColor"
        strokeWidth="3.4"
        strokeLinecap="round"
      />
    </svg>
  )
}

// Count-up floors, matching `formatClock`, so the button text and the
// accessible name do not disagree by a second. Countdown ceils.
function splitTime(ms: number, countingUp: boolean): SplitTime {
  const safe = typeof ms === 'number' && Number.isFinite(ms) ? Math.max(0, ms) : 0
  const totalSeconds = countingUp ? Math.floor(safe / 1000) : Math.ceil(safe / 1000)
  return {
    hours: Math.floor(totalSeconds / 3600),
    minutes: Math.floor((totalSeconds % 3600) / 60),
    seconds: totalSeconds % 60,
  }
}
