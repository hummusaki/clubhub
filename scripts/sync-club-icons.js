import fs from 'node:fs'
import { createHash } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { excludedIconIds } from '../src/utils/clubIcons.js'
import { discoverProfileImage, resolveIcon } from './club-icon-sources.js'

const { clubs } = JSON.parse(fs.readFileSync('public/clubhub-data.json'))
const catalog = JSON.parse(fs.readFileSync('collector/clubs.json'))
const byId = new Map(catalog.map(club => [club.instagram || club.id, club]))
const manifestPath = 'src/data/clubIcons.json'
const manifest = JSON.parse(fs.readFileSync(manifestPath))
const directory = 'public/club-icons'
fs.mkdirSync(directory, { recursive: true })

// The college account explicitly covers both College Nine and John R. Lewis.
// The athletics directory lists the Spirit Squad separately from Dance + Spirit.
const sharedProfiles = new Map([
  ['noig_john_r_lewis_college_student_senate', 'ucsc9_jrl'],
  ['noig_ucsc_spirit_squad', 'ucsc_spirit'],
  // The retired handle's saved profile image and the current account share a media ID.
  ['ucscpokemonclub', 'pokemonclubatucsc'],
])

// Some older snapshots also have a noig_ row for the same organization.
// Only reuse an account if the name AND official description uniquely match.
function profileFor(club) {
  if (sharedProfiles.has(club.id)) return sharedProfiles.get(club.id)
  if (club.instagram || !club.directoryDescription) return club.instagram
  const matches = clubs.filter(other => other.instagram && other.name === club.name &&
    other.directoryDescription === club.directoryDescription)
  return matches.length === 1 ? matches[0].instagram : null
}

let rateLimited = false
async function instagram(handle) {
  if (rateLimited) return null
  await delay(1000)
  try {
    return await discoverProfileImage(handle)
  } catch (error) {
    if (error.status === 429) {
      rateLimited = true
      console.warn('Instagram rate limit reached. Pausing profile lookups for this run.')
    }
    return null
  }
}

const daily = process.argv.includes('--daily')
const refresh = process.argv.includes('--refresh')
const weekday = new Date().getUTCDay()
let updated = 0
const missing = []
for (const club of clubs) {
  const { id } = club
  if (excludedIconIds.has(id) || !/^[a-z0-9][a-z0-9_.-]*$/i.test(id)) {
    missing.push(id)
    continue
  }
  const file = directory + '/' + id + '.webp'
  const previous = fs.existsSync(file) && Object.hasOwn(manifest, id) && manifest[id]
  // Distribute existing profiles across the week. Always try missing icons.
  const due = daily && createHash('sha256').update(id).digest()[0] % 7 === weekday
  if (previous && !refresh && !due) continue
  const entry = byId.get(id)
  const result = await resolveIcon({
    ...club,
    instagram: profileFor(club),
    iconUrl: entry?.iconUrl || club.iconUrl,
    discordIconUrl: club.discordIconUrl || entry?.discordIconUrl,
    discordServerName: club.discordServerName || entry?.discordServerName,
  }, previous && previous.split('-')[0], { instagram })
  if (!result) {
    if (!previous) missing.push(id)
    continue
  }
  const version = result.source + '-' + createHash('sha256').update(result.bytes).digest('hex').slice(0, 12)
  if (previous === version) continue
  fs.writeFileSync(file, result.bytes)
  manifest[id] = version
  updated++
}
const sorted = Object.fromEntries(Object.keys(manifest).sort().map(id => [id, manifest[id]]))
fs.writeFileSync(manifestPath, JSON.stringify(sorted, null, 2) + '\n')
console.log('Cached ' + (clubs.length - missing.length) + '/' + clubs.length + ' club icons, ' + updated + ' updated.')
if (missing.length) console.log('Missing icons:', missing.join(', '))
