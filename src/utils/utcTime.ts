/** SQLite may omit Z; observation and expiry timestamps still represent UTC. */
export function utcTimestamp(value: string): number {
  const iso = value.replace(/(\.\d{3})\d+/, '$1')
  return Date.parse(/[zZ]$|[+-]\d{2}:\d{2}$/.test(iso) ? iso : `${iso}Z`)
}
