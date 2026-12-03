import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { Check, ChevronDown, Star, X } from 'lucide-react'
import { normalizeClubKey } from '../utils/calendarSync'
import { matchesSearchQuery, parseSearchQuery } from '../utils/search'
import { ClubAvatar, IconButton, SegmentedControl, cleanText } from './ui'
import FavoriteClubStrip from './FavoriteClubStrip'

const clubNameCollator = new Intl.Collator(undefined, { sensitivity: 'base' })

function FavoriteButton({ club, favorite, onToggle, buttonRef }) {
  const name = cleanText(club.name)
  return (
    <button type="button" ref={buttonRef} className="task-club-star"
      aria-label={`Favorite ${name}`} aria-pressed={favorite} onClick={() => onToggle(club.id)}>
      <Star aria-hidden="true" size={18} fill={favorite ? 'currentColor' : 'none'} />
    </button>
  )
}

export default function TaskClubSwitcher({ clubs, selectedClub, favoriteClubIds, onSelect, onToggleFavorite, onReorderFavorite,
  stripMode, onStripModeChange, iconsOnly, onIconsOnlyChange, joinedClubOrder, onReorderJoined }) {
  const panelId = useId()
  const root = useRef(null)
  const trigger = useRef(null)
  const panel = useRef(null)
  const search = useRef(null)
  const stars = useRef(new Map())
  const refocusId = useRef(null)
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const favorites = new Set(favoriteClubIds)
  const selectedId = normalizeClubKey(selectedClub?.id)
  const searchTerms = parseSearchQuery(query)
  const matches = clubs.filter(club => matchesSearchQuery(searchTerms, {
    primary: [cleanText(club.name)], secondary: [club.instagram, club.id],
  })).sort((a, b) => clubNameCollator.compare(a.name, b.name) || String(a.id).localeCompare(String(b.id)))
  const byId = new Map(clubs.map(club => [normalizeClubKey(club.id), club]))
  const starred = favoriteClubIds.map(id => byId.get(id)).filter(Boolean)
  const mode = stripMode ?? (starred.length ? 'starred' : 'all')
  const allIds = new Set([...joinedClubOrder, ...byId.keys()])
  const switcherClubs = mode === 'starred' ? starred : [...allIds].map(id => byId.get(id)).filter(Boolean)
  const matchingIds = new Set(matches.map(club => normalizeClubKey(club.id)))
  const favoriteMatches = starred.filter(club => matchingIds.has(normalizeClubKey(club.id)))
  const otherMatches = matches.filter(club => !favorites.has(normalizeClubKey(club.id)))
  const firstMatch = favoriteMatches[0] || otherMatches[0]

  function close(restoreFocus = true) {
    panel.current?.close()
    setOpen(false)
    setQuery('')
    if (restoreFocus) trigger.current?.focus({ preventScroll: true })
  }

  function positionMenu() {
    if (!trigger.current || !panel.current?.open || window.matchMedia('(max-width: 639px)').matches) return
    const container = root.current.getBoundingClientRect()
    const button = trigger.current.getBoundingClientRect()
    const width = panel.current.offsetWidth
    const left = Math.min(container.width - width, button.right - container.left - width)
    panel.current.style.setProperty('--club-menu-left', `${Math.max(0, left)}px`)
    panel.current.style.setProperty('--club-menu-top', `${button.bottom - container.top}px`)
  }

  useLayoutEffect(() => {
    if (!open || !panel.current) return
    const dialog = panel.current
    const mobile = window.matchMedia('(max-width: 639px)')
    function show() {
      if (dialog.open) dialog.close()
      if (mobile.matches) dialog.showModal()
      else dialog.show()
      positionMenu()
      search.current?.focus({ preventScroll: true })
    }
    show()
    mobile.addEventListener('change', show)
    const observer = new ResizeObserver(positionMenu)
    observer.observe(root.current)
    window.addEventListener('resize', positionMenu)
    return () => {
      mobile.removeEventListener('change', show)
      observer.disconnect()
      window.removeEventListener('resize', positionMenu)
      if (dialog.open) dialog.close()
    }
  }, [open])

  useLayoutEffect(() => {
    if (open) positionMenu()
  }, [open, switcherClubs.length, iconsOnly])

  useEffect(() => {
    if (!open) return
    function onOutside(event) {
      if (trigger.current?.contains(event.target)) return
      const dialog = panel.current
      if (!dialog?.contains(event.target)) {
        close(false)
        return
      }
      if (event.target !== dialog) return
      const { left, right, top, bottom } = dialog.getBoundingClientRect()
      if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) close()
    }
    document.addEventListener('pointerdown', onOutside)
    return () => document.removeEventListener('pointerdown', onOutside)
  }, [open])

  useLayoutEffect(() => {
    const id = refocusId.current
    if (!id) return
    refocusId.current = null
    stars.current.get(id)?.focus()
  }, [favoriteClubIds])

  function select(club) {
    onSelect(club.id)
    close()
  }

  function renderGroup(label, list) {
    if (!list.length) return []
    return [
      <li key={label} className="task-club-group"><h3>{label}</h3></li>,
      ...list.map(club => {
        const id = normalizeClubKey(club.id)
        const current = id === selectedId
        return (
          <li key={club.id} className="task-club-row" data-current={current || undefined}>
            <button className="task-club-option" type="button" aria-current={current || undefined}
              onClick={() => select(club)}>
              <ClubAvatar club={club} size={32} />
              <span className="wrap-anywhere min-w-0">{cleanText(club.name)}</span>
              {current && <Check size={17} aria-hidden="true" className="ml-auto shrink-0" />}
            </button>
            <FavoriteButton club={club} favorite={favorites.has(id)}
              buttonRef={element => { if (element) stars.current.set(id, element); else stars.current.delete(id) }}
              onToggle={clubId => {
                refocusId.current = id
                onToggleFavorite(clubId)
              }} />
          </li>
        )
      }),
    ]
  }

  const menuProps = {
    ref: trigger,
    'aria-expanded': open,
    'aria-haspopup': 'dialog',
    'aria-controls': panelId,
    onClick: () => open ? close() : setOpen(true),
  }

  return (
    <div className="task-switcher" ref={root}>
      {clubs.length > 0 && (
        <div className="task-favorite-controls">
          {switcherClubs.length > 0 ? (
            <FavoriteClubStrip key={`${mode}-${iconsOnly}`} clubs={switcherClubs} selectedId={selectedId} onSelect={onSelect}
              iconsOnly={iconsOnly}
              label={mode === 'starred' ? 'Starred clubs' : 'Joined clubs'}
              onReorder={mode === 'starred' ? onReorderFavorite : onReorderJoined} />
          ) : <span className="text-sm text-[var(--text-muted)]">Star a club to show it here.</span>}
          <IconButton size="sm" variant="outlined" ariaLabel="Switch club or change strip view" title="Switch club or change strip view" {...menuProps}>
            <ChevronDown size={17} aria-hidden="true" />
          </IconButton>
        </div>
      )}
      <div className="task-selected-club">
        {selectedClub && <>
          <ClubAvatar club={selectedClub} size={30} />
          <h2 className="min-w-0 wrap-anywhere font-semibold">{cleanText(selectedClub.name)}</h2>
          <FavoriteButton club={selectedClub} favorite={favorites.has(selectedId)} onToggle={onToggleFavorite} />
        </>}
      </div>
      <dialog id={panelId} ref={panel} className="task-switcher-panel" aria-label="Switch club"
        onCancel={event => { event.preventDefault(); close() }}
        onKeyDown={event => {
          if (event.key === 'Escape') {
            event.preventDefault()
            close()
          }
        }}>
        <div className="task-switcher-content">
          <form className="task-switcher-search" onSubmit={event => {
            event.preventDefault()
            if (firstMatch) select(firstMatch)
          }}>
            <input ref={search} type="search" aria-label="Search clubs" placeholder="Search clubs…"
              autoComplete="off" value={query} onChange={event => setQuery(event.target.value)} />
            <button type="button" className="task-club-star" aria-label="Close switcher" onClick={() => close()}>
              <X size={18} aria-hidden="true" />
            </button>
          </form>
          <div className="task-switcher-display">
            <div className="task-switcher-setting">
              <span>Show in strip</span>
              <SegmentedControl size="sm" ariaLabel="Show in club strip" showCheck={false} value={mode}
                options={[{ value: 'all', label: 'All clubs' }, { value: 'starred', label: 'Starred only' }]}
                onChange={onStripModeChange} />
            </div>
            <div className="task-switcher-setting">
              <span>Club labels</span>
              <SegmentedControl size="sm" ariaLabel="Club strip labels" showCheck={false} value={iconsOnly}
                options={[{ value: false, label: 'Icons + names' }, { value: true, label: 'Icons only' }]}
                onChange={onIconsOnlyChange} />
            </div>
          </div>
          {firstMatch ? (
            <ul className="task-club-list">
              {[...renderGroup('Favorites', favoriteMatches), ...renderGroup('Other clubs', otherMatches)]}
            </ul>
          ) : <p className="p-3 text-sm text-[var(--text-muted)]" role="status">No clubs match your search.</p>}
        </div>
      </dialog>
    </div>
  )
}
