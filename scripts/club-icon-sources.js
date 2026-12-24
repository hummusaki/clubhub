import sharp from 'sharp'
import { isClubImage } from '../src/utils/clubIcons.js'

// Only fetch public profile images on their original hosts. Never follow redirects
// into an arbitrary URL supplied in a club's bio or an Open Graph tag.
export function imageSource(value) {
  const url = URL.parse(value)
  if (!url || url.protocol !== 'https:' || url.username || url.password || url.port) return null
  const { hostname, pathname } = url
  if (/\.(cdninstagram\.com|fbcdn\.net)$/.test(hostname) && /\/t\d+\.\d+-(15|19)\//.test(pathname)) return 'instagram'
  if (hostname === 'ugc.production.linktr.ee') return 'linktree'
  if (hostname === 'cdn.discordapp.com' && /^\/icons\/\d+\//.test(pathname)) return 'discord'
  if (hostname === 'storage.googleapis.com' && pathname.startsWith('/dse_reccenter2_ucsc_public/image/')) return 'recreation'
  return null
}

export function profileImage(html, handle) {
  const tags = {}
  for (const [tag] of html.matchAll(/<meta\s[^>]*>/gi)) {
    const property = tag.match(/\bproperty=["']og:(url|type|image)["']/i)?.[1]
    if (property) tags[property] = tag.match(/\bcontent=["']([^"']+)["']/i)?.[1]?.replaceAll('&amp;', '&')
  }
  const profile = URL.parse(tags.url)
  if (tags.type !== 'profile' || profile?.hostname !== 'www.instagram.com' ||
      profile.pathname.toLowerCase().replace(/\/$/, '') !== '/' + handle.toLowerCase()) return null
  return imageSource(tags.image) === 'instagram' ? tags.image : null
}

async function download(url, type, limit) {
  const res = await fetch(url, { signal: AbortSignal.timeout(12000), redirect: 'error' })
  if (!res.ok || !res.headers.get('content-type')?.startsWith(type)) {
    await res.body?.cancel()
    throw Object.assign(new Error('Unexpected response ' + res.status), { status: res.status })
  }
  const chunks = []
  let size = 0
  for await (const chunk of res.body) {
    size += chunk.length
    if (size > limit) throw new Error('Response too large')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}

export async function discoverProfileImage(handle) {
  if (!/^[a-z0-9._]{1,30}$/i.test(handle) || /^\.+$/.test(handle)) return null
  const html = await download('https://www.instagram.com/' + handle + '/', 'text/html', 2_000_000)
  return profileImage(html.toString(), handle)
}

// Only use the avatar on a club's own bio link. Linktree also embeds dozens
// of unrelated creators' avatars and a landscape sharing card.
export function linktreeImage(html) {
  const avatar = html.match(/<img\s[^>]*data-testid=["']ProfileImage["'][^>]*>/i)?.[0]
  const url = avatar?.match(/\ssrc=["']([^"']+)["']/i)?.[1]?.replaceAll('&amp;', '&')
  return imageSource(url) === 'linktree' ? url : null
}

async function discoverLinktreeImage(website) {
  const url = URL.parse(website)
  if (url?.hostname !== 'linktr.ee' || !/^\/[a-z0-9._-]+\/?$/i.test(url.pathname)) return null
  const html = await download('https://linktr.ee' + url.pathname, 'text/html', 2_000_000)
  return linktreeImage(html.toString())
}

export async function iconBytes(url) {
  if (!imageSource(url)) throw new Error('Unsupported icon source')
  return normalizeIcon(await download(url, 'image/', 4_000_000))
}

export async function normalizeIcon(bytes) {
  const image = sharp(bytes, { limitInputPixels: 16_000_000 })
  const { width, height, format } = await image.metadata()
  if (!['jpeg', 'webp', 'png', 'gif'].includes(format) || Math.min(width, height) < 48 ||
      Math.max(width, height) > 1.25 * Math.min(width, height)) throw new Error('Invalid avatar')
  return image.autoOrient().resize(192, 192, { fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 92 }).toBuffer()
}

const priority = ['instagram', 'linktree', 'discord', 'recreation']

// Preserve a good cached profile when a refresh fails. An invite or directory
// cover should never replace it just because Instagram was temporarily down.
export async function resolveIcon(club, previousSource, {
  instagram = discoverProfileImage, linktree = discoverLinktreeImage, load = iconBytes,
} = {}) {
  const direct = [club.profilePictureUrl, club.iconUrl, club.discordIconUrl]
  for (const source of priority) {
    const urls = direct.filter(url => imageSource(url) === source)
    if (source === 'instagram' && club.instagram) urls.unshift(await instagram(club.instagram).catch(() => null))
    if (source === 'linktree' && club.website) urls.unshift(await linktree(club.website).catch(() => null))
    for (const url of new Set(urls)) {
      if (!isClubImage(url, club)) continue
      const bytes = await load(url).catch(() => null)
      if (bytes) return { source, bytes }
    }
    if (source === previousSource) break
  }
  return null
}
