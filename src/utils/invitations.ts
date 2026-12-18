import { readLocal, writeLocal } from './localData'

export type Invitation = {
  code: string
  expires_at: string
  kind: 'family' | 'duo'
  owner?: string
  guest?: string
  pending?: string
}
const KEY = 'mealInvitations:v2'
const MAX_ACTIVE = 64
export function invitations() {
  const saved = readLocal(KEY)
  const valid = (Array.isArray(saved) ? saved : []).filter(
    (entry): entry is Invitation =>
      typeof entry?.code === 'string' &&
      /^[\w-]{20,60}$/.test(entry.code) &&
      Date.parse(entry.expires_at) > Date.now() &&
      (entry.kind === 'duo' || entry.kind === 'family')
  )
  if (Array.isArray(saved) && saved.length !== valid.length) writeLocal(KEY, valid, true)
  return valid
}

export function findOwner(kind: 'family' | 'duo', code?: string) {
  const match = invitations().find((i) => i.owner && (code ? i.code === code : i.kind === kind))
  if (match) return match
  const old = readLocal('room:' + kind) as Invitation | null
  return old?.owner && (!code || old.code === code) && Date.parse(old.expires_at) > Date.now()
    ? { ...old, kind }
    : undefined
}

export function storeInvitation(entry: Invitation) {
  const rest = invitations().filter((i) => i.code !== entry.code)
  // Keep the active owner's ability to close an order even if many guest links have been opened.
  const next = [entry, ...rest.filter((i) => i.owner), ...rest.filter((i) => !i.owner)]
  return writeLocal(KEY, next.slice(0, MAX_ACTIVE))
}

export function forgetInvitation(code: string, kind: Invitation['kind']) {
  const legacy = readLocal('room:' + kind) as Invitation | null
  if (legacy?.code === code) writeLocal('room:' + kind, null, true)
  writeLocal(
    KEY,
    invitations().filter((i) => i.code !== code),
    true
  )
}
