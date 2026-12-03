// One project card.
//
// The front is the dial: countdown or stopwatch. The button in the middle of
// the ring pauses and resumes. Under the digits, one row holds the mode swap,
// the focus checkbox, and reset. Stats sits at the top right and turns the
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
// read 00:00:00 while the ring starts empty. Only the countdown opens the
// number wheel.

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
import { ClockBack, ClockTitle, FocusToggle, TurnButton } from './ClockBack'
import { ClockIcon } from './ClockIcon'
import { IconChooser } from './IconChooser'
import { NumberWheel } from './NumberWheel'

// The SVG ring is 120px. The CSS face is 148px, and the number wheel is the
// same 148px, so opening the wheel does not change the card height.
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
  onArchive: () => void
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
  onArchive,
  dragging,
  dragStyle,
  onReorderPointerDown,
  onReorderPointerMove,
  onReorderPointerUp,
  onReorderKeyDown,
}: ClockCardProps) {
  const [editingIcon, setEditingIcon] = useState(false)
  const [editingPart, setEditingPart] = useState<TimePart | null>(null)
  // `seenMode` lets us notice a countdown/stopwatch swap during render and
  // drop the open wheel before paint. Otherwise one frame would keep showing
  // the previous face's hours, minutes, and seconds.
  const [seenMode, setSeenMode] = useState(clock.mode)
  const countingUp = clock.mode === 'up'
  const [draftParts, setDraftParts] = useState(() => splitTime(clock.remainingMs, countingUp))
  if (clock.mode !== seenMode) {
    setSeenMode(clock.mode)
    setEditingPart(null)
    setDraftParts(splitTime(displayClock(clock, now), countingUp))
  }
  const editorRef = useRef<HTMLDivElement>(null)
  const faceRef = useRef<HTMLDivElement>(null)
  const timeRef = useRef<HTMLDivElement>(null)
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
  // Set for the commit that follows Reset. A wheel unmount can still emit a
  // scroll-driven onChange in that commit; ignoring it stops the old draft
  // (often the countdown's time) from being written back over the reset.
  const suppressTimeEdit = useRef(false)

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

  // Cleared after paint, so it covers the reset commit's layout effects and
  // nothing later. A new wheel opened afterwards edits normally.
  useEffect(() => {
    suppressTimeEdit.current = false
  })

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
  // While a wheel is open, the digits show the draft so they track the wheel
  // before the parent state comes back. After a mode change in this same
  // render, `seenMode` is still the old mode until the restart, so the draft
  // is ignored and the new face's live time is shown instead.
  const shown =
    editingPart && clock.mode === seenMode ? draftParts : splitTime(shownMs, countingUp)
  const finished = (!countingUp && clock.status === 'done') || capped

  // Opening a part snapshots the live time into the draft first. Clicking the
  // part that is already open closes the wheel. The stopwatch has no wheel.
  function choosePart(part: TimePart) {
    if (countingUp) return
    if (editingPart === null) setDraftParts(splitTime(shownMs, countingUp))
    setEditingPart((current) => (current === part ? null : part))
  }

  function changePart(next: number) {
    if (suppressTimeEdit.current || !editingPart) return
    const parts = { ...draftParts, [editingPart]: next }
    setDraftParts(parts)
    onTimeChange(parts.hours * 3600 + parts.minutes * 60 + parts.seconds)
  }

  // Close the wheel and zero its draft before the parent reset lands, so the
  // label cannot keep showing the previous digits. On the stopwatch that draft
  // is 0. On the countdown it is the set length, which is what reset restores.
  function resetClock() {
    suppressTimeEdit.current = true
    setEditingPart(null)
    setDraftParts(countingUp ? { hours: 0, minutes: 0, seconds: 0 } : splitTime(clock.durationMs, false))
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

  useEffect(() => {
    if (!editingPart) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setEditingPart(null)
    }
    const onPointer = (event: PointerEvent) => {
      const target = event.target
      if (!(target instanceof Node)) return
      if (faceRef.current?.contains(target) || timeRef.current?.contains(target)) return
      setEditingPart(null)
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('pointerdown', onPointer)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('pointerdown', onPointer)
    }
  }, [editingPart])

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
          <div className="face" ref={faceRef}>
            {editingPart ? (
              <NumberWheel
                key={editingPart}
                label={PART_LABEL[editingPart]}
                value={draftParts[editingPart]}
                max={editingPart === 'hours' ? 99 : 59}
                onChange={changePart}
              />
            ) : (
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
            )}
            {editingPart || finished ? null : (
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
            <div className="time" ref={timeRef}>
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
                    <button
                      type="button"
                      className="time-part"
                      aria-pressed={editingPart === part}
                      aria-label={`${PART_LABEL[part]} for ${clock.label}`}
                      onClick={() => choosePart(part)}
                    >
                      {String(shown[part]).padStart(2, '0')}
                    </button>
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
              onTitleChange={onTitleChange}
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
function splitTime(ms: number, countingUp: boolean) {
  const safe = typeof ms === 'number' && Number.isFinite(ms) ? Math.max(0, ms) : 0
  const totalSeconds = countingUp ? Math.floor(safe / 1000) : Math.ceil(safe / 1000)
  return {
    hours: Math.floor(totalSeconds / 3600),
    minutes: Math.floor((totalSeconds % 3600) / 60),
    seconds: totalSeconds % 60,
  }
}
