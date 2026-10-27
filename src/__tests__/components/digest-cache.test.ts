import { businessDateKey, cacheExpiry, digestExpiry } from '../../components/DigestCard/cache'

const now = Date.parse('2026-10-26T23:00:00Z')
const digest = {
  id: 1,
  digest_date: '2026-10-27T00:00:00',
  summary: '近48小时采集的美食热度',
  top_foods: ['火锅'],
  recommendation: null,
  updated_at: '2026-10-26T23:00:00',
  valid_until: '2026-10-27T01:00:00.123456',
}

it('uses China business date regardless of the device timezone', () => {
  expect(businessDateKey(now)).toBe('2026-10-27')
})

it('treats timezone-less SQLite expiry as UTC and handles sub-ms precision', () => {
  expect(digestExpiry(digest, now)).toBe(Date.parse('2026-10-27T01:00:00.123Z'))
})

it('accepts an explicit timezone and never caches beyond China midnight', () => {
  expect(digestExpiry({ ...digest, valid_until: '2026-10-28T23:00:00+08:00' }, now))
    .toBe(Date.parse('2026-10-27T16:00:00Z'))
})

it.each([null, 'bad', {}, { ...digest, valid_until: 'invalid' }, { ...digest, summary: '' }])(
  'rejects malformed cached digest %p', (data) => {
    expect(digestExpiry(data, now)).toBe(0)
  },
)

it('rejects future-clock cache entries and expires exactly at 15 minutes', () => {
  expect(cacheExpiry({ digest, fetchedAt: now + 1 }, now)).toBe(0)
  expect(cacheExpiry({ digest, fetchedAt: now - 15 * 60 * 1000 }, now)).toBe(0)
})
