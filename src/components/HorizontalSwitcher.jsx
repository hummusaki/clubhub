import { Children, useId, useLayoutEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { IconButton } from './ui'

export default function HorizontalSwitcher({ label, selectedId, decoration, customScrollbar = false, children }) {
  const id = useId()
  const switcher = useRef(null)
  const viewport = useRef(null)
  const track = useRef(null)
  const [scroll, setScroll] = useState({ position: 0, max: 0, thumbWidth: 0 })
  const itemKeys = JSON.stringify(Children.toArray(children).map(item => item.key).sort())
  const canScroll = scroll.max > 1
  const canScrollBack = scroll.position > 1
  const canScrollForward = scroll.position < scroll.max - 1

  function measure() {
    const node = viewport.current
    if (!node) return
    const { clientWidth, scrollWidth, scrollLeft } = node
    const fitsWithoutControls = customScrollbar && track.current.offsetWidth <= switcher.current.clientWidth + 1
    const max = fitsWithoutControls ? 0 : Math.max(0, scrollWidth - clientWidth)
    const position = Math.min(max, Math.max(0, Math.round(scrollLeft)))
    const thumbWidth = customScrollbar && max > 1
      ? Math.min(clientWidth, Math.max(32, Math.round(clientWidth ** 2 / scrollWidth))) : 0
    setScroll(previous => previous.position === position && previous.max === max && previous.thumbWidth === thumbWidth
      ? previous : { position, max, thumbWidth })
  }

  function reveal(button) {
    const node = viewport.current
    if (!node || !button) return
    const bounds = node.getBoundingClientRect()
    const item = button.getBoundingClientRect()
    if (item.left < bounds.left + 4) node.scrollLeft += item.left - bounds.left - 4
    else if (item.right > bounds.right - 4) node.scrollLeft += item.right - bounds.right + 4
  }

  useLayoutEffect(() => {
    const observer = new ResizeObserver(measure)
    observer.observe(viewport.current)
    observer.observe(track.current)
    measure()
    return () => observer.disconnect()
  }, [])

  useLayoutEffect(() => {
    reveal(viewport.current?.querySelector('[aria-pressed="true"], [aria-selected="true"]'))
    measure()
  }, [selectedId, itemKeys])

  function step(direction) {
    const node = viewport.current
    if (node) node.scrollBy({ left: direction * node.clientWidth * .75 })
  }

  function scrollWithKeys(event) {
    const amount = {
      ArrowLeft: -40, ArrowDown: -40, ArrowRight: 40, ArrowUp: 40,
      PageDown: -viewport.current.clientWidth, PageUp: viewport.current.clientWidth,
    }[event.key]
    if (amount === undefined) return
    event.preventDefault()
    viewport.current.scrollBy({ left: amount })
  }

  return (
    <div ref={switcher} className="horizontal-switcher" data-custom-scrollbar={customScrollbar || undefined}
      role="group" aria-label={label}>
      <div id={id} ref={viewport} className="horizontal-switcher-viewport" onScroll={measure}
        onFocus={event => reveal(event.target)}>
        <div ref={track} className="horizontal-switcher-track">{decoration}{children}</div>
      </div>
      {canScroll && (
        <div className="horizontal-switcher-arrows">
          <IconButton size="sm" ariaLabel={`Scroll ${label} left`} aria-disabled={!canScrollBack} onClick={() => step(-1)}>
            <ChevronLeft size={16} />
          </IconButton>
          <IconButton size="sm" ariaLabel={`Scroll ${label} right`} aria-disabled={!canScrollForward} onClick={() => step(1)}>
            <ChevronRight size={16} />
          </IconButton>
        </div>
      )}
      {customScrollbar && canScroll && (
        <input type="range" className="horizontal-switcher-scrollbar"
          aria-label={`Scroll ${label.toLowerCase()}`} aria-controls={id}
          aria-valuetext={`${Math.round(scroll.position / scroll.max * 100)}%`}
          min={0} max={scroll.max} value={scroll.position} style={{ '--scroll-thumb-width': `${scroll.thumbWidth}px` }}
          onChange={event => {
            viewport.current.scrollLeft = Number(event.target.value)
            measure()
          }} onKeyDown={scrollWithKeys} />
      )}
    </div>
  )
}
