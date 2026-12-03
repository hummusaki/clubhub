import { calendarEventDate } from './calendarDates.js'

export const DASHBOARD_SECTIONS = {
  summary: 'Summary counts',
  schedule: 'Upcoming schedule',
  announcements: 'Announcements',
  clubs: 'Starred clubs',
  resources: 'Resources',
  miniCalendar: 'Mini calendar',
}

const PREVIOUS_DEFAULT_SECTIONS = new Map([
  [1, ['summary', 'schedule', 'announcements', 'clubs', 'resources']],
  [2, ['clubs', 'schedule', 'announcements', 'resources', 'summary']],
])

export const DEFAULT_DASHBOARD_LAYOUT = {
  version: 3, sections: ['schedule', 'clubs', 'announcements', 'resources'],
}

function sameOrder(sections, order) {
  return sections.length === order.length && sections.every((id, index) => id === order[index])
}

export function isDefaultDashboardOrder(sections) {
  return sameOrder(sections, DEFAULT_DASHBOARD_LAYOUT.sections)
}

export function normalizeDashboardLayout(saved) {
  const { version, sections } = DEFAULT_DASHBOARD_LAYOUT
  const priorDefault = PREVIOUS_DEFAULT_SECTIONS.get(saved?.version)
  if (!Array.isArray(saved?.sections) || (!priorDefault && saved.version !== version)) {
    return { version, sections: [...sections] }
  }

  const savedSections = [...new Set(saved.sections.filter(id => Object.hasOwn(DASHBOARD_SECTIONS, id)))]
  const isPreviousDefault = priorDefault && sameOrder(savedSections, priorDefault)
  return { version, sections: isPreviousDefault ? [...sections] : savedSections }
}

export function positionDefaultDashboard(heights, gap) {
  const positions = {
    schedule: { column: 0, top: 0 },
    clubs: { column: 1, top: 0 },
    announcements: { column: 0, top: heights.schedule + gap },
    resources: { column: 1, top: heights.clubs + gap },
  }
  return {
    positions,
    height: Math.max(positions.announcements.top + heights.announcements, positions.resources.top + heights.resources),
  }
}

export function splitDashboardSchedule(items) {
  const datedItems = items.filter(item => item.id && calendarEventDate(item))
  const meeting = datedItems.find(item => item.kind === 'meeting')
  return { meeting, upcoming: datedItems.filter(item => item.id !== meeting?.id) }
}

export function dashboardColumnCounts(sections, maximum) {
  const counts = {}
  let run = []
  function finishRun() {
    const columns = Math.min(maximum, run.length === 4 ? 2 : run.length)
    for (const id of run) counts[id] = columns
    run = []
  }

  for (const id of sections) {
    if (id === 'summary') {
      finishRun()
      counts[id] = 1
    } else {
      run.push(id)
    }
  }
  finishRun()
  return counts
}

function isScheduleResourcesPair(id, next) {
  return (id === 'schedule' && next === 'resources') || (id === 'resources' && next === 'schedule')
}

export function packDashboardWidgets(sections, heights, columnCounts, gap) {
  let bottoms = [0]
  let previousTop = -1
  let previousColumn = -1
  const positions = {}

  for (let index = 0; index < sections.length; index += 1) {
    const id = sections[index]
    const columns = columnCounts[id]
    if (bottoms.length !== columns || id === 'summary') {
      bottoms = Array(columns).fill(Math.max(...bottoms))
    }

    const next = sections[index + 1]
    const pair = columns > 1 && isScheduleResourcesPair(id, next)
    const available = bottoms.map((bottom, column) => ({
      column,
      top: Math.max(bottom, previousTop + Number(column <= previousColumn)),
    }))
    const candidates = pair
      ? available.slice(0, -1).map(({ column, top }) => ({ column, top: Math.max(top, available[column + 1].top) }))
      : available
    const { column: firstColumn } = candidates.reduce((best, slot) => slot.top < best.top ? slot : best)
    const count = pair ? 2 : 1

    for (let offset = 0; offset < count; offset += 1) {
      const column = firstColumn + offset
      const key = sections[index + offset]
      // The neighboring cards each start where there is room in their own column.
      const { top } = available[column]
      positions[key] = { column, top }
      bottoms[column] = top + heights[key] + gap
      if (top >= previousTop) {
        previousColumn = column
        previousTop = top
      }
    }
    if (pair) index += 1
  }

  return { positions, height: Math.max(0, Math.max(...bottoms) - gap) }
}
