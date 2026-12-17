// A short visit on the Unbroken tab. A six-frame sprite plays once, the line
// matches the success rate, and then the stats show again.

import { useEffect, useRef, type ReactNode } from 'react'

const VISIT_MS = 1700

type StreakCheerProps = {
  sessions: number
  percent: number
  label: string
  onDone: () => void
}

export function StreakCheer({ sessions, percent, label, onDone }: StreakCheerProps) {
  const onDoneRef = useRef(onDone)
  useEffect(() => {
    onDoneRef.current = onDone
  }, [onDone])

  useEffect(() => {
    const id = window.setTimeout(() => onDoneRef.current(), VISIT_MS)
    return () => window.clearTimeout(id)
  }, [])

  return (
    <div className="streak-cheer" role="status" aria-live="polite">
      <div className="streak-sprite" aria-hidden="true">
        <Frame n={1}>
          <circle cx="32" cy="40" r="5" />
        </Frame>
        <Frame n={2}>
          <ellipse cx="32" cy="36" rx="7" ry="10" />
          <circle cx="32" cy="44" r="3" />
        </Frame>
        <Frame n={3}>
          <circle cx="32" cy="24" r="6" />
          <circle cx="44" cy="36" r="6" />
          <circle cx="32" cy="36" r="4" />
        </Frame>
        <Frame n={4}>
          <circle cx="32" cy="18" r="7" />
          <circle cx="46" cy="32" r="7" />
          <circle cx="32" cy="46" r="7" />
          <circle cx="18" cy="32" r="7" />
          <circle cx="32" cy="32" r="4" />
        </Frame>
        <Frame n={5}>
          <circle cx="28" cy="22" r="6" />
          <circle cx="40" cy="34" r="6" />
          <circle cx="28" cy="46" r="6" />
          <circle cx="16" cy="34" r="6" />
          <circle cx="28" cy="34" r="3.5" />
          <rect x="46" y="16" width="6" height="10" rx="2" transform="rotate(28 49 21)" />
        </Frame>
        <Frame n={6}>
          <circle cx="32" cy="20" r="6" />
          <circle cx="44" cy="32" r="6" />
          <circle cx="32" cy="44" r="6" />
          <circle cx="20" cy="32" r="6" />
          <circle cx="32" cy="32" r="3.5" />
          <circle cx="12" cy="14" r="2" />
          <circle cx="52" cy="16" r="1.6" />
          <circle cx="50" cy="48" r="2" />
        </Frame>
      </div>
      <p className="streak-line">{streakMessage(percent, sessions, label)}</p>
    </div>
  )
}

function Frame({ n, children }: { n: number; children: ReactNode }) {
  return (
    <svg className="streak-frame" data-frame={n} viewBox="0 0 64 64">
      {children}
    </svg>
  )
}

function streakMessage(percent: number, sessions: number, label: string): string {
  const word = sessions === 1 ? 'session' : 'sessions'
  if (percent >= 100) return `Woohoo, perfect. ${label} is 100% across ${sessions} ${word}!`
  if (percent >= 80) return `Strong run. ${label} is ${percent}% unbroken over ${sessions} ${word}.`
  if (percent >= 60) return `Nice pace on ${label}. ${percent}% unbroken. One more clean finish lifts it.`
  if (percent >= 40) return `Climbing. ${label} is ${percent}% unbroken. A clean run moves it up.`
  return `Every clean finish counts. ${label} is ${percent}% so far. The next one helps.`
}
