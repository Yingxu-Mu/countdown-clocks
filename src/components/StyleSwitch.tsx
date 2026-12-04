// Theme radios. Three names show at a time, in the same pill the header used
// when there were only Paper, Signal, and Tide. The strip scrolls freely: a
// wheel or trackpad moves it by that distance, and it can stop with a name
// cut by the window. Chevrons slide it the same way. Arrow keys still move
// the selection, and the window follows just enough to keep that name in view.

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type Dispatch,
  type KeyboardEvent,
  type SetStateAction,
} from 'react'
import { THEMES, type ThemeId } from '../types'

const WINDOW = 3
// Room between a revealed name and the clip, so the name does not sit on the border.
const SLACK = 12

type StyleSwitchProps = {
  theme: ThemeId
  onChange: (theme: ThemeId) => void
}

export function StyleSwitch({ theme, onChange }: StyleSwitchProps) {
  const buttons = useRef<Partial<Record<ThemeId, HTMLButtonElement | null>>>({})
  const trackRef = useRef<HTMLDivElement>(null)
  const windowRef = useRef<HTMLDivElement>(null)
  const switchRef = useRef<HTMLDivElement>(null)
  const placed = useRef(false)
  const active = THEMES.find((item) => item.id === theme) ?? THEMES[0]
  const [edges, setEdges] = useState(() => ({ atStart: windowStart(theme) === 0, atEnd: false }))

  useLayoutEffect(() => {
    const track = trackRef.current
    const frame = windowRef.current
    if (!track || !frame) return

    const measure = () => {
      const boxes = THEMES.map((item) => buttons.current[item.id]?.getBoundingClientRect() ?? null)
      if (boxes.some((box) => box === null)) return
      // The frame stays the widest trio, so shorter names do not shrink the pill.
      const count = Math.min(WINDOW, boxes.length)
      let widest = 0
      for (let index = 0; index <= boxes.length - count; index += 1) {
        const from = boxes[index]
        const to = boxes[index + count - 1]
        if (!from || !to) continue
        widest = Math.max(widest, to.right - from.left)
      }
      frame.style.width = `${Math.ceil(widest)}px`
      syncEdges(frame, setEdges)
    }

    measure()
    if (!placed.current) {
      const button = buttons.current[THEMES[windowStart(theme)]?.id ?? theme]
      const left = button ? contentLeft(frame, button) : 0
      frame.scrollLeft = Math.max(0, left - SLACK)
      placed.current = true
    } else {
      revealTheme(frame, buttons.current[theme])
    }
    syncEdges(frame, setEdges)

    const observer = new ResizeObserver(measure)
    observer.observe(track)
    return () => observer.disconnect()
  }, [theme])

  useEffect(() => {
    const node = switchRef.current
    const frame = windowRef.current
    if (!node || !frame) return

    const onScroll = () => syncEdges(frame, setEdges)
    const onWheel = (event: WheelEvent) => {
      const distance = wheelDistance(event)
      if (distance === 0) return
      event.preventDefault()
      frame.scrollLeft += distance
    }
    frame.addEventListener('scroll', onScroll, { passive: true })
    node.addEventListener('wheel', onWheel, { passive: false })
    return () => {
      frame.removeEventListener('scroll', onScroll)
      node.removeEventListener('wheel', onWheel)
    }
  }, [])

  function nudge(direction: number) {
    const frame = windowRef.current
    if (!frame) return
    frame.scrollBy({ left: direction * (frame.clientWidth / WINDOW), behavior: scrollBehavior() })
  }

  function move(delta: number) {
    const current = THEMES.findIndex((item) => item.id === theme)
    const next = THEMES[(current + delta + THEMES.length) % THEMES.length]
    if (!next) return
    onChange(next.id)
    queueMicrotask(() => buttons.current[next.id]?.focus())
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      event.preventDefault()
      move(1)
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      event.preventDefault()
      move(-1)
    }
  }

  return (
    <div className="style-setting">
      <span id="style-label" className="setting-label">
        Style
      </span>
      <div className="style-switch" ref={switchRef}>
        <button
          type="button"
          className="style-nudge"
          aria-label="Show earlier styles"
          disabled={edges.atStart}
          onClick={() => nudge(-1)}
        >
          <Chevron direction="left" />
        </button>
        <div
          ref={windowRef}
          role="radiogroup"
          aria-labelledby="style-label"
          className="style-window"
          onKeyDown={onKeyDown}
        >
          <div ref={trackRef} className="style-track">
            {THEMES.map((item) => (
              <button
                key={item.id}
                ref={(node) => {
                  buttons.current[item.id] = node
                }}
                type="button"
                role="radio"
                aria-checked={item.id === theme}
                tabIndex={item.id === theme ? 0 : -1}
                onClick={() => onChange(item.id)}
              >
                <span className={`swatch swatch-${item.id}`} aria-hidden="true" />
                {item.label}
              </button>
            ))}
          </div>
        </div>
        <button
          type="button"
          className="style-nudge"
          aria-label="Show later styles"
          disabled={edges.atEnd}
          onClick={() => nudge(1)}
        >
          <Chevron direction="right" />
        </button>
      </div>
      <p className="setting-note">{active.note}</p>
    </div>
  )
}

function syncEdges(
  frame: HTMLDivElement,
  setEdges: Dispatch<SetStateAction<{ atStart: boolean; atEnd: boolean }>>,
) {
  const max = frame.scrollWidth - frame.clientWidth
  const atStart = frame.scrollLeft <= 1
  const atEnd = max <= 1 || frame.scrollLeft >= max - 1
  setEdges((current) =>
    current.atStart === atStart && current.atEnd === atEnd ? current : { atStart, atEnd },
  )
}

// Positive means "later styles", matching a downward wheel notch and a
// swipe toward the left (the content moves left, revealing what is on the right).
function wheelDistance(event: WheelEvent): number {
  const dominant = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY
  if (dominant === 0) return 0
  if (event.deltaMode === WheelEvent.DOM_DELTA_LINE) return dominant * 16
  if (event.deltaMode === WheelEvent.DOM_DELTA_PAGE) return dominant * 80
  return dominant
}

function windowStart(theme: ThemeId) {
  const index = Math.max(0, THEMES.findIndex((item) => item.id === theme))
  const maxStart = Math.max(THEMES.length - WINDOW, 0)
  return Math.min(Math.max(index - 1, 0), maxStart)
}

// Bring a chosen name fully inside the window, a little in from the clip.
// A name that is already inside stays where it is.
function contentLeft(frame: HTMLElement, button: HTMLElement) {
  return button.getBoundingClientRect().left - frame.getBoundingClientRect().left + frame.scrollLeft
}

function revealTheme(frame: HTMLDivElement, button: HTMLButtonElement | null | undefined) {
  if (!button) return
  const left = contentLeft(frame, button)
  const right = left + button.getBoundingClientRect().width
  const viewLeft = frame.scrollLeft
  const viewRight = viewLeft + frame.clientWidth
  const max = Math.max(0, frame.scrollWidth - frame.clientWidth)
  let next = viewLeft
  if (left < viewLeft + SLACK) next = Math.max(0, left - SLACK)
  else if (right > viewRight - SLACK) next = Math.min(max, right - frame.clientWidth + SLACK)
  if (Math.abs(next - viewLeft) <= 1) return
  frame.scrollTo({ left: next, behavior: scrollBehavior() })
}

function scrollBehavior(): ScrollBehavior {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
}

function Chevron({ direction }: { direction: 'left' | 'right' }) {
  return (
    <svg className="style-chevron" viewBox="0 0 16 16" aria-hidden="true">
      <path
        d={direction === 'left' ? 'M10 3.5 5.5 8 10 12.5' : 'M6 3.5 10.5 8 6 12.5'}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}
