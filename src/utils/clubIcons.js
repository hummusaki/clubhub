// These directory rows refer to the University of Colombo School of Computing
// and a broken athletics page, respectively. Neither represents a Santa Cruz club.
export const excludedIconIds = new Set(['rac_ucsc', 'noig_ucsc_page_not_found_404_club'])

// Historical snapshots sometimes stored a Discord invite's icon in every image
// field, even when it belonged to Linktree's own community server.
function matchesDiscordServer(club) {
  if (!club?.discordServerName) return true
  if (/linktree community/i.test(club.discordServerName)) return false
  if (!club.name) return true
  const words = text => text.toLowerCase().match(/[\p{L}\d]{3,}/gu) || []
  const server = words(club.discordServerName)
  const generic = /^(the|and|for|club|ucsc|santa|cruz|student|students|association|society|community)$/
  const name = words(club.name)
  const acronym = name.filter(word => word !== 'ucsc').map(word => word[0]).join('')
  return server.includes(acronym) || name.some(word => !generic.test(word) && server.includes(word))
}

export function isClubImage(value, club, now = Date.now()) {
  if (!value || typeof value !== 'string' || excludedIconIds.has(club?.id)) return false
  let url
  try {
    url = new URL(value, 'https://clubhub.local/')
  } catch {
    return false
  }
  if (!['https:', 'http:'].includes(url.protocol)) return false
  // Baskin's directory uses event photos and stock photos as cover art.
  if (url.hostname === 'undergrad.engineering.ucsc.edu' && !/logo|icon/i.test(url.pathname)) return false
  if (/\.(cdninstagram\.com|fbcdn\.net)$/.test(url.hostname)) {
    if (url.pathname.includes('/573323465_1219825463302212_7278921664109726296_n.png')) return false
    const expires = parseInt(url.searchParams.get('oe'), 16)
    if (expires * 1000 <= now) return false
  }
  if (url.hostname === 'cdn.discordapp.com' || value === club?.discordIconUrl) {
    if (url.pathname.startsWith('/icons/1445915582825369631/')) return false
    return matchesDiscordServer(club)
  }
  return true
}

export function clubImageCandidates(club, manifest, base = './') {
  const id = String(club?.id || club?.instagram || '').toLowerCase()
  if (excludedIconIds.has(id)) return []
  const cached = Object.hasOwn(manifest, id) && manifest[id]
  const urls = [club?.logoUrl, club?.profilePictureUrl, club?.iconUrl, club?.discordIconUrl]
  const candidates = [...new Set(urls)].filter(url => isClubImage(url, club))
  if (cached) candidates.unshift(base + 'club-icons/' + id + '.webp?v=' + cached)
  return candidates
}
