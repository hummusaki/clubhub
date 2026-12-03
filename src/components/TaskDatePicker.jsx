import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { Calendar, ChevronDown, ChevronLeft, ChevronRight, X } from 'lucide-react'
import { parseYmdLocal, toLocalYmd } from '../utils/calendarDates'
import { useAnchoredPopup } from './Select'
import { Button, IconButton } from './ui'

const monthFormat = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' })
const dateFormat = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
const dayFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'full' })
const weekdays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

function shiftDays(date, amount) {
  const next = new Date(date)
  next.setDate(next.getDate() + amount)
  return next
}

function shiftMonth(date, amount) {
  const next = new Date(date)
  const day = next.getDate()
  next.setDate(1)
  next.setMonth(next.getMonth() + amount)
  const lastDay = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate()
  next.setDate(Math.min(day, lastDay))
  return next
}

export default function TaskDatePicker({ value = '', onChange, compact = false, ariaLabel = 'Due date' }) {
  const popupId = useId()
  const headingId = useId()
  const root = useRef(null)
  const trigger = useRef(null)
  const panel = useRef(null)
  const focusDay = useRef(null)
  const shouldFocusDay = useRef(false)
  const [open, setOpen] = useState(false)
  const [cursor, setCursor] = useState(() => parseYmdLocal(toLocalYmd(new Date())))
  useAnchoredPopup(open, root, panel, { minWidth: 296, maxHeight: 350, preferredHeight: 324 })

  useLayoutEffect(() => {
    if (!open || !shouldFocusDay.current) return
    shouldFocusDay.current = false
    focusDay.current?.focus()
  }, [open, cursor])

  useEffect(() => {
    if (!open) return
    function dismissOutside(event) {
      if (!root.current?.contains(event.target)) setOpen(false)
    }
    document.addEventListener('pointerdown', dismissOutside)
    document.addEventListener('focusin', dismissOutside)
    return () => {
      document.removeEventListener('pointerdown', dismissOutside)
      document.removeEventListener('focusin', dismissOutside)
    }
  }, [open])

  const today = toLocalYmd(new Date())
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(value) ? parseYmdLocal(value) : null
  const selected = parsed && toLocalYmd(parsed) === value ? parsed : null
  const monthStart = shiftDays(cursor, 1 - cursor.getDate())
  const gridStart = shiftDays(monthStart, -((monthStart.getDay() + 6) % 7))
  const activeYmd = toLocalYmd(cursor)

  function close() {
    setOpen(false)
    trigger.current?.focus({ preventScroll: true })
  }

  function selectDay(value) {
    onChange?.(value)
    close()
  }

  function handleDayKeys(event, date) {
    let next
    switch (event.key) {
      case 'ArrowLeft': next = shiftDays(date, -1); break
      case 'ArrowRight': next = shiftDays(date, 1); break
      case 'ArrowUp': next = shiftDays(date, -7); break
      case 'ArrowDown': next = shiftDays(date, 7); break
      case 'Home': next = shiftDays(date, -((date.getDay() + 6) % 7)); break
      case 'End': next = shiftDays(date, (7 - date.getDay()) % 7); break
      case 'PageUp': next = shiftMonth(date, event.shiftKey ? -12 : -1); break
      case 'PageDown': next = shiftMonth(date, event.shiftKey ? 12 : 1); break
      default: return
    }
    event.preventDefault()
    shouldFocusDay.current = true
    setCursor(next)
  }

  return (
    <div ref={root} className="relative w-full" onKeyDown={event => {
      if (!open || event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      close()
    }}>
      <div className="task-date-field" data-open={open || undefined}>
        <button ref={trigger} type="button" aria-label={selected ? `${ariaLabel}, ${dateFormat.format(selected)}` : ariaLabel}
          aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? popupId : undefined}
          className="ui-touch task-date-trigger" onClick={() => {
            if (open) return close()
            shouldFocusDay.current = true
            setCursor(selected || parseYmdLocal(today))
            setOpen(true)
          }}>
          <Calendar size={15} aria-hidden="true" className="shrink-0 text-[var(--text-muted)]" />
          <span className={`truncate ${compact ? 'text-xs' : 'text-sm'} ${selected ? 'font-medium' : 'text-[var(--text-muted)]'}`}>
            {selected ? dateFormat.format(selected) : 'Choose a date'}
          </span>
          <ChevronDown size={14} aria-hidden="true" className="ml-auto shrink-0 text-[var(--text-muted)]" />
        </button>
        {selected && <IconButton size="sm" ariaLabel="Clear due date" onClick={() => selectDay('')}><X size={14} /></IconButton>}
      </div>
      {open && (
        <div ref={panel} id={popupId} popover="manual" role="dialog" aria-label="Choose due date"
          className="anchored-popup task-date-calendar">
          <div className="task-date-calendar-heading">
            <IconButton size="sm" ariaLabel="Previous month" onClick={() => setCursor(date => shiftMonth(date, -1))}>
              <ChevronLeft size={18} aria-hidden="true" />
            </IconButton>
            <h3 id={headingId} aria-live="polite" className="text-sm font-semibold">{monthFormat.format(cursor)}</h3>
            <IconButton size="sm" ariaLabel="Next month" onClick={() => setCursor(date => shiftMonth(date, 1))}>
              <ChevronRight size={18} aria-hidden="true" />
            </IconButton>
          </div>
          <table role="grid" aria-labelledby={headingId} className="task-date-grid">
            <thead><tr>{weekdays.map(day => <th key={day} scope="col" aria-label={day}>{day.slice(0, 2)}</th>)}</tr></thead>
            <tbody>
              {Array.from({ length: 6 }, (_, week) => (
                <tr key={week}>
                  {Array.from({ length: 7 }, (_, weekday) => {
                    const date = shiftDays(gridStart, week * 7 + weekday)
                    const ymd = toLocalYmd(date)
                    const active = ymd === activeYmd
                    return (
                      <td key={ymd} aria-selected={ymd === value}>
                        <button type="button" ref={active ? focusDay : null} tabIndex={active ? 0 : -1}
                          aria-label={dayFormat.format(date)} aria-current={ymd === today ? 'date' : undefined}
                          data-outside={date.getMonth() !== cursor.getMonth() || undefined}
                          onClick={() => selectDay(ymd)} onKeyDown={event => handleDayKeys(event, date)}>
                          {date.getDate()}
                        </button>
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          <div className="task-date-calendar-footer">
            {selected && <Button size="sm" variant="text-neutral" onClick={() => selectDay('')}>Clear</Button>}
            <Button size="sm" variant="text" onClick={() => selectDay(today)}>Today</Button>
          </div>
        </div>
      )}
    </div>
  )
}
