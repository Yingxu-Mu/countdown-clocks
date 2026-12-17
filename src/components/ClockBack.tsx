// The back of a project card.
//
// Accumulate is the default view. Today is the large figure and the total sits
// under it. A line under those shows each day's running time for the past
// week. Unbroken is the other view: the rate of focused countdowns that
// reached zero without a pause, reset, edit, or flip. The radio only switches
// the view. The clock button in the top right turns back to the dial. Archive
// and delete share the bottom row. Delete asks for a second click.
//
// An open attempt is shown as a provisional success so the rate moves as soon
// as a clean focused run starts, and falls back if that run is interrupted.

import { useEffect, useRef, useState } from 'react'
import { displayAccrued, todayAccrued, weekSeries } from '../ledger'
import { formatKept } from '../time'
import type { Clock, ClockKind } from '../types'
import { ClockIcon } from './ClockIcon'
import { StreakCheer } from './StreakCheer'

type ClockBackProps = {
  clock: Clock
  now: number
  onKind: (kind: ClockKind) => void
  onArchive: () => void
  onDelete: () => void
  onTurn: () => void
  onTitleChange: (label: string) => void
  cheer: { sessions: number; percent: number } | null
  onCheerDone: () => void
}

export function ClockBack({
  clock,
  now,
  onKind,
  onArchive,
  onDelete,
  onTurn,
  onTitleChange,
  cheer,
  onCheerDone,
}: ClockBackProps) {
  const unbroken = clock.kind === 'continuous'
  // Count the in-progress clean run as a success for the percentage only.
  // The stored `successes` value is not incremented until the countdown ends.
  const live = clock.attemptOpen ? 1 : 0
  const successes = clock.successes + live
  const failures = clock.failures
  const attempts = successes + failures
  const kept = displayAccrued(clock, now)
  const today = todayAccrued(clock, now)
  const week = weekSeries(clock, now)

  return (
    <div className="card card-face card-back">
      <div className="card-top">
        <span className="card-top-space" aria-hidden="true" />
        <div className="card-heading">
          <span className="icon-slot">
            <ClockIcon icon={clock.icon} className="card-icon" />
          </span>
          <ClockTitle label={clock.label} onChange={onTitleChange} />
        </div>
        <button
          type="button"
          className="corner-action"
          aria-label={`Show the clock for ${clock.label}`}
          data-hint="Clock"
          onClick={onTurn}
        >
          <ClockFaceIcon />
        </button>
      </div>

      <div className="segment insight-kind" role="radiogroup" aria-label={`How ${clock.label} keeps time`}>
          <button
            type="button"
            role="radio"
            aria-checked={!unbroken}
            onClick={() => onKind('accumulate')}
          >
            Accumulate
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={unbroken}
            onClick={() => onKind('continuous')}
          >
            Unbroken
          </button>
      </div>

      <div className="insight">
        {unbroken ? (
          <>
            <div className="rates">
              <div>
                <p className="insight-value">{rateLabel(successes, attempts)}</p>
                <p className="insight-caption">Success</p>
              </div>
              <div>
                <p className="insight-value">{rateLabel(failures, attempts)}</p>
                <p className="insight-caption">Failure</p>
              </div>
            </div>
            <p className="insight-note">
              {attempts === 0
                ? 'A countdown counts when focus is on and it reaches the end without a pause.'
                : clock.attemptOpen && clock.successes + clock.failures === 0
                  ? 'This run is still going.'
                  : clock.attemptOpen
                    ? `${clock.successes} completed · ${clock.failures} stopped · this run is still going`
                    : `${clock.successes} completed · ${clock.failures} stopped`}
            </p>
          </>
        ) : (
          <>
            <div className="kept kept-today">
              <p className="insight-value">{formatKept(today)}</p>
              <p className="insight-caption">Today</p>
            </div>
            <div className="kept kept-total">
              <p className="insight-small">{formatKept(kept)}</p>
              <p className="insight-caption">Total time</p>
            </div>
            <WeekLine label={clock.label} days={week} />
          </>
        )}
        {unbroken && cheer ? (
          <StreakCheer
            sessions={cheer.sessions}
            percent={cheer.percent}
            label={clock.label}
            onDone={onCheerDone}
          />
        ) : null}
      </div>
      <div className="actions dial-actions back-actions">
        <button
          type="button"
          className="btn btn-secondary"
          aria-label={`Archive ${clock.label}`}
          data-hint="Archive"
          onClick={onArchive}
        >
          <ArchiveIcon />
        </button>
        <DeleteButton label={clock.label} onDelete={onDelete} icon />
      </div>
    </div>
  )
}

function ClockFaceIcon() {
  return (
    <svg className="face-icon" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="7.25" fill="none" stroke="currentColor" strokeWidth="1.7" />
      <path
        d="M12 8.4V12.2l2.5 1.6"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function TrashIcon() {
  return (
    <svg className="archive-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5.2 7.4h13.6" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      <path
        d="M9.2 7.3V5.7c0-.6.5-1.1 1.1-1.1h3.4c.6 0 1.1.5 1.1 1.1v1.6"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
      <path
        d="M7.3 7.4l.7 11c.06.7.64 1.2 1.34 1.2h5.32c.7 0 1.28-.5 1.34-1.2l.7-11"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <path d="M10.3 11.2v5M13.7 11.2v5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  )
}

function ArchiveIcon() {
  return (
    <svg className="archive-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M4.2 9.4h15.6v8.1a1.4 1.4 0 0 1-1.4 1.4H5.6a1.4 1.4 0 0 1-1.4-1.4V9.4z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <path
        d="M3.4 6.2h17.2v3.2H3.4z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <path d="M10 13.3h4" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  )
}

function WeekLine({ label, days }: { label: string; days: { label: string; name: string; ms: number }[] }) {
  const padX = 6
  const padTop = 12
  const base = 88
  const max = Math.max(1, ...days.map((day) => day.ms))
  const coords = days.map((day, index) => {
    const x = padX + (index * (100 - padX * 2)) / (days.length - 1)
    const y = padTop + (1 - day.ms / max) * (base - padTop)
    return { x, y, ...day }
  })
  const line = coords.map((point) => `${point.x},${point.y}`).join(' ')
  const lastX = coords[coords.length - 1]?.x ?? padX
  const area = `${padX},${base} ${line} ${lastX},${base}`
  const summary = coords.map((point) => `${point.name} ${formatKept(point.ms)}`).join(', ')

  return (
    <figure className="week">
      <div className="week-plot">
        <svg
          className="week-line"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          role="img"
          aria-label={`Running time this week for ${label}: ${summary}`}
        >
          <line
            x1={padX}
            y1={base}
            x2={100 - padX}
            y2={base}
            stroke="var(--line)"
            strokeWidth="1"
            vectorEffect="non-scaling-stroke"
          />
          <polygon points={area} fill="var(--accent)" opacity="0.16" />
          <polyline
            points={line}
            fill="none"
            stroke="var(--accent)"
            strokeWidth="2"
            strokeLinejoin="round"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        {coords.map((point, index) => (
          <button
            key={`${point.name}-${index}`}
            type="button"
            className="week-point"
            data-place={index === 0 ? 'start' : index === coords.length - 1 ? 'end' : 'mid'}
            data-stack={point.y < 42 ? 'below' : 'above'}
            style={{ left: `${point.x}%`, top: `${point.y}%` }}
            aria-label={`${point.name}, ${formatKept(point.ms)}`}
          >
            <span className="week-dot" data-today={index === coords.length - 1 ? 'true' : undefined} />
            <span className="week-tip" aria-hidden="true">
              <span className="week-tip-name">{point.name}</span>
              <span className="week-tip-time">{formatKept(point.ms)}</span>
            </span>
          </button>
        ))}
      </div>
      <div className="week-days" aria-hidden="true">
        {coords.map((point, index) => (
          <span key={`${point.label}-${index}`}>{point.label}</span>
        ))}
      </div>
    </figure>
  )
}

export function ClockTitle({ label, onChange }: { label: string; onChange: (label: string) => void }) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(label)
  const cancel = useRef(false)

  function commit() {
    if (cancel.current) {
      cancel.current = false
      return
    }
    const next = draft.trim().slice(0, 40)
    setEditing(false)
    if (next && next !== label) onChange(next)
    else setDraft(label)
  }

  return (
    <h3 className="card-label">
      {editing ? (
        <input
          className="title-input"
          value={draft}
          maxLength={40}
          aria-label={`Name for ${label}`}
          autoFocus
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              commit()
            }
            if (event.key === 'Escape') {
              event.preventDefault()
              cancel.current = true
              setDraft(label)
              setEditing(false)
            }
          }}
        />
      ) : (
        <button
          type="button"
          className="title-button"
          title={`Rename ${label}`}
          aria-label={`Rename ${label}`}
          onClick={() => {
            setDraft(label)
            setEditing(true)
          }}
        >
          {label}
        </button>
      )}
    </h3>
  )
}

// First click arms the button. A second click deletes the project.
// Escape, or a press anywhere else, cancels it. On a card the idle button is
// an icon; the archive list uses the words.
export function DeleteButton({
  label,
  onDelete,
  icon = false,
}: {
  label: string
  onDelete: () => void
  icon?: boolean
}) {
  const [armed, setArmed] = useState(false)
  const ref = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!armed) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setArmed(false)
    }
    const onPointer = (event: PointerEvent) => {
      if (event.target instanceof Node && ref.current?.contains(event.target)) return
      setArmed(false)
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('pointerdown', onPointer)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('pointerdown', onPointer)
    }
  }, [armed])

  return (
    <button
      ref={ref}
      type="button"
      className={icon ? 'btn btn-secondary' : 'btn btn-quiet'}
      data-armed={armed ? 'true' : 'false'}
      data-hint={icon && !armed ? 'Delete' : undefined}
      aria-label={armed ? `Confirm delete ${label}` : `Delete ${label}`}
      onClick={() => {
        if (!armed) {
          setArmed(true)
          return
        }
        onDelete()
      }}
    >
      {armed ? 'Confirm' : icon ? <TrashIcon /> : 'Delete'}
    </button>
  )
}

// Checkbox for focus mode. Checked runs can become Unbroken successes or
// failures. Unchecked countdowns keep their time on Accumulate and stay out
// of the Unbroken rate. Whether the countdown keeps going is the other check.
export function FocusToggle({
  label,
  hint = 'Focus',
  pressed,
  onChange,
}: {
  label: string
  hint?: string
  pressed: boolean
  onChange: (focus: boolean) => void
}) {
  return (
    <button
      type="button"
      className="focus-toggle"
      role="checkbox"
      aria-checked={pressed}
      aria-label={`Focus mode for ${label}`}
      data-hint={hint}
      onClick={() => onChange(!pressed)}
    >
      <svg className="focus-icon" viewBox="0 0 24 24" aria-hidden="true">
        <rect
          x="4.5"
          y="4.5"
          width="15"
          height="15"
          rx="3"
          fill={pressed ? 'currentColor' : 'none'}
          stroke="currentColor"
          strokeWidth="1.7"
        />
        {pressed ? (
          <path
            d="M7.6 12.2l2.9 2.9 6-6.4"
            fill="none"
            stroke="var(--on-accent)"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ) : null}
      </svg>
    </button>
  )
}

// Checkbox for keeping a finished countdown running. Checked, the countdown
// rolls onto the stopwatch. Unchecked, it stays on the countdown and shows Done.
export function ContinuousToggle({
  label,
  pressed,
  onChange,
}: {
  label: string
  pressed: boolean
  onChange: (continuous: boolean) => void
}) {
  return (
    <button
      type="button"
      className="focus-toggle continuous-toggle"
      role="checkbox"
      aria-checked={pressed}
      aria-label={`Continuous for ${label}`}
      data-hint="Continuous"
      onClick={() => onChange(!pressed)}
    >
      <svg className="focus-icon" viewBox="0 0 24 24" aria-hidden="true">
        <path
          d="M5.2 12h11.2"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
        />
        <path
          d="M13.2 7.6 17.8 12l-4.6 4.4"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M7.4 8.2v7.6"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
        />
      </svg>
    </button>
  )
}

// Swaps countdown and stopwatch. The mark is the two circling arrows.
export function TurnButton({
  label,
  hint,
  pressed = false,
  onClick,
}: {
  label: string
  hint?: string
  pressed?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      className="turn-card"
      aria-pressed={pressed}
      aria-label={label}
      data-hint={hint}
      onClick={onClick}
    >
      <svg className="flip-icon" viewBox="0 0 24 24" aria-hidden="true">
        <path
          d="M4.5 8.4c2.3-2.5 5.4-3.7 8.4-3.2 2.3.4 4.2 1.7 5.3 3.5"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
        />
        <path
          d="M15.4 6.4 18.5 8.8 15.6 11.2"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M19.5 15.6c-2.3 2.5-5.4 3.7-8.4 3.2-2.3-.4-4.2-1.7-5.3-3.5"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
        />
        <path
          d="M8.6 17.6 5.5 15.2 8.4 12.8"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </button>
  )
}

function rateLabel(count: number, attempts: number): string {
  if (attempts === 0) return '—'
  return `${Math.round((count / attempts) * 100)}%`
}
