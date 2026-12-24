import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { createHash } from 'node:crypto'
import sharp from 'sharp'
import { clubImageCandidates, isClubImage } from '../src/utils/clubIcons.js'
import { imageSource, linktreeImage, normalizeIcon, profileImage, resolveIcon } from '../scripts/club-icon-sources.js'
import { closeDb, getAllCollectorData, setDictEntry, upsertCollectorData } from '../server/database.js'

const photo = 'https://scontent.cdninstagram.com/v/t51.2885-19/123_n.jpg?size=150&oe=ffffffff'
const discord = 'https://cdn.discordapp.com/icons/12345/abcdef.png'
const club = { id: 'slug.art', name: 'Slug Art', instagram: 'slug.art', discordServerName: 'UCSC Slug Art', discordIconUrl: discord }

test('extracts only the requested Instagram profile image, preserving signed parameters', () => {
  const page = `<meta property="og:type" content="profile">
    <meta property='og:url' content='https://www.instagram.com/Slug.Art/'>
    <meta content="${photo.replace('&', '&amp;')}" property="og:image">`
  assert.equal(profileImage(page, club.instagram), photo)
  assert.equal(profileImage(page, 'different'), null)
  assert.equal(profileImage(page.replace('profile', 'article'), club.instagram), null)
  assert.equal(profileImage(page.replace('cdninstagram.com', 'cdninstagram.com.example.org'), club.instagram), null)
  assert.equal(imageSource('https://storage.googleapis.com/other-bucket/image/a.jpg'), null)
  assert.equal(imageSource('https://undergrad.engineering.ucsc.edu/club-group-photo.jpeg'), null)
})

test('Linktree uses the club avatar and ignores recommendations, blank avatars and sharing cards', () => {
  const url = 'https://ugc.production.linktr.ee/avatar.png'
  const unrelated = '<meta property="og:image" content="card.jpg"><img src="suggestion.png">'
  assert.equal(linktreeImage(unrelated), null)
  assert.equal(linktreeImage(unrelated + '<img data-testid="ProfileImage" src="https://assets.production.linktr.ee/blank-avatar.svg">'), null)
  assert.equal(linktreeImage(unrelated + `<img src="${url}" data-testid="ProfileImage">`), url)
})

test('icon processing rejects corrupt images, tracking pixels and banners, and preserves proportions', async () => {
  const png = (width, height) => sharp({ create: { width, height, channels: 4, background: '#ff00ff80' } }).png().toBuffer()
  await assert.rejects(normalizeIcon(Buffer.from('<html>unavailable</html>')))
  await assert.rejects(normalizeIcon(await png(1, 1)))
  await assert.rejects(normalizeIcon(await png(600, 300)))
  const image = await sharp(await normalizeIcon(await png(480, 400))).metadata()
  assert.deepEqual([image.format, image.width, image.height, image.hasAlpha], ['webp', 192, 160, true])
})

test('failed lookups can fill missing icons but never downgrade a cached profile', async () => {
  const unavailable = async () => { throw new Error('offline') }
  const sources = { instagram: unavailable, load: async url => Buffer.from(url) }
  assert.equal(await resolveIcon(club, 'instagram', sources), null)
  assert.equal((await resolveIcon(club, null, sources)).source, 'discord')
  assert.equal((await resolveIcon({ ...club, profilePictureUrl: photo }, 'discord', sources)).source, 'instagram')
  assert.equal(await resolveIcon(club, null, { ...sources, load: unavailable }), null)
})

test('client uses the local icon under the deployment base, then distinct working alternatives', () => {
  const record = { ...club, profilePictureUrl: photo, iconUrl: photo }
  assert.deepEqual(clubImageCandidates(record, { 'slug.art': 'instagram-abc' }, '/clubhub/'),
    ['/clubhub/club-icons/slug.art.webp?v=instagram-abc', photo, discord])
  assert.equal(isClubImage(photo.replace('ffffffff', '00000001'), club), false)
  assert.equal(isClubImage('https://undergrad.engineering.ucsc.edu/files/orgs-tbp.jpg', club), false)
  assert.equal(isClubImage(photo.replace('123_n.jpg', '573323465_1219825463302212_7278921664109726296_n.png'), club), false)
  assert.equal(isClubImage(discord, { ...club, discordServerName: 'Other Community' }), false)
  assert.deepEqual(clubImageCandidates({ ...club, discordServerName: '🌳 Linktree Community', profilePictureUrl: discord }, {}), [])
  assert.equal(isClubImage(discord.replace('12345', '1445915582825369631'), {}), false)
  assert.deepEqual(clubImageCandidates({ id: 'rac_ucsc', profilePictureUrl: photo }, {}), [])
})

test('database export keeps a club profile independent of the invite icon', t => {
  process.env.CLUBHUB_DB_PATH = ':memory:'
  t.after(closeDb)
  upsertCollectorData({ clubs: [{ ...club, profilePictureUrl: photo }] })
  setDictEntry('source:discord:invite_' + club.id, { iconUrl: discord })
  const [record] = getAllCollectorData().clubs
  assert.equal(record.profilePictureUrl, photo)
  assert.equal(record.discordIconUrl, discord)
})

test('the shipped icon cache covers most clubs with decodable, versioned thumbnails', async () => {
  const manifest = JSON.parse(fs.readFileSync('src/data/clubIcons.json'))
  const { clubs } = JSON.parse(fs.readFileSync('public/clubhub-data.json'))
  const covered = clubs.filter(c => clubImageCandidates(c, manifest)[0]?.startsWith('./club-icons/'))
  assert.ok(covered.length >= clubs.length * 0.9)
  for (const [id, version] of Object.entries(manifest)) {
    const bytes = fs.readFileSync('public/club-icons/' + id + '.webp')
    const digest = createHash('sha256').update(bytes).digest('hex').slice(0, 12)
    assert.equal(version.split('-')[1], digest, id)
    const { info } = await sharp(bytes).raw().toBuffer({ resolveWithObject: true })
    assert.ok(Math.max(info.width, info.height) <= 192 && Math.min(info.width, info.height) >= 48, id)
  }
})
