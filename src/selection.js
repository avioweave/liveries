// The gallery's "Send to hangar" message: a tiny, documented format (docs/FORMAT.md, "Selection message") that any
// page on the same origin can listen for. It goes out two ways at once:
//   - BroadcastChannel 'avioweave-livery'          an open hangar tab updates live
//   - localStorage 'avioweave.livery.selection'    a hangar tab opened later picks up the last choice
//
//   { id: 'C02', type: 'airplane', palette: 'default' | 'colorful' | 'custom',
//     colors: { primary, accent, base },     only when palette is 'custom' (#RRGGBB)
//     registration: 'NAVIO',                  optional, up to 8 letters and digits
//     catalog: 'https://.../catalog.json',    optional: where the design came from
//     sentAt: '2026-12-28T03:00:00.000Z' }
import { TYPE_NAMES } from './types.js'

export const SELECTION_CHANNEL = 'avioweave-livery'
export const SELECTION_KEY = 'avioweave.livery.selection'
const HEX = /^#[0-9a-fA-F]{6}$/

// Build a clean selection message (throws on a bad id or type).
export function makeSelection ({ id, type = 'airplane', palette = 'default', colors = null, registration = '', catalog = null, backing = null, textColor = null, body = null } = {}) {
  if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,32}$/.test(id)) throw new TypeError(`Selection needs a design id, got ${JSON.stringify(id)}`)
  if (!TYPE_NAMES.includes(type)) throw new RangeError(`Unknown aircraft type "${type}"`)
  const message = { id, type, palette: palette === 'key' ? 'default' : palette }
  if (!['default', 'colorful', 'custom'].includes(message.palette)) message.palette = 'default'
  if (message.palette === 'custom') {
    if (!colors || !['primary', 'accent', 'base'].every(k => HEX.test(colors[k] ?? ''))) throw new TypeError('A custom palette needs colors { primary, accent, base } as #RRGGBB')
    message.colors = { primary: colors.primary.toUpperCase(), accent: colors.accent.toUpperCase(), base: colors.base.toUpperCase() }
  }
  const reg = String(registration || '').trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 8)
  if (reg) message.registration = reg
  // Registration style (registration slot version 1): backing 'none' | 'auto' | 'panel', textColor 'auto' or #RRGGBB.
  if (['none', 'auto', 'panel'].includes(backing)) message.backing = backing
  if (textColor && (textColor === 'auto' || HEX.test(textColor))) message.textColor = textColor === 'auto' ? 'auto' : textColor.toUpperCase()
  // Which body picture: 'clean' (the default: pattern without the plain registration area) or 'original'.
  if (body === 'clean' || body === 'original') message.body = body
  if (catalog) message.catalog = String(catalog)
  message.sentAt = new Date().toISOString()
  return message
}

// Send a selection to every listening page on this origin (and remember it). Returns the message.
export function sendSelection (selection, { storage = globalThis.localStorage, Channel = globalThis.BroadcastChannel } = {}) {
  const message = makeSelection(selection)
  try { storage?.setItem(SELECTION_KEY, JSON.stringify(message)) } catch { /* private mode: live channel only */ }
  if (Channel) {
    const channel = new Channel(SELECTION_CHANNEL)
    channel.postMessage(message)
    channel.close()
  }
  return message
}

// The last selection sent (or null).
export function readSelection ({ storage = globalThis.localStorage } = {}) {
  try { return JSON.parse(storage?.getItem(SELECTION_KEY) ?? 'null') } catch { return null }
}

// Listen for selections; returns a function that stops listening.
export function onSelection (callback, { Channel = globalThis.BroadcastChannel } = {}) {
  const channel = new Channel(SELECTION_CHANNEL)
  channel.onmessage = event => callback(event.data)
  return () => channel.close()
}
