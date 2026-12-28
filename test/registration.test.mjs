// Registration slots, contrast and layout (src/registration.js).
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { registrationSlots, registrationFromBodyID, layoutRegistration, chooseRegistrationStyle, worstContrast, contrastRatio, KEY_COLORS, BACKINGS } from '../src/index.js'

const catalog = JSON.parse(fs.readFileSync(new URL('../liveries/catalog.json', import.meta.url)))
const key = { primary: KEY_COLORS.primary, accent: KEY_COLORS.accent, base: KEY_COLORS.base }
const only = paint => ({ primary: 0, accent: 0, base: 0, [paint]: 1, dominant: { primary: 0, accent: 0, base: 0, [paint]: 1 } })

test('WCAG contrast ratios', () => {
  assert.equal(+contrastRatio('#000000', '#FFFFFF').toFixed(2), 21)
  assert.equal(+contrastRatio('#FFFFFF', '#FFFFFF').toFixed(2), 1)
  assert.ok(contrastRatio('#767676', '#FFFFFF') >= 4.5 && contrastRatio('#777777', '#FFFFFF') < 4.5, 'the WCAG 4.5 boundary sits between #767676 and #777777')
})

test('every catalog design has a version 1 slot per body side, equal to its bodyID box', () => {
  for (const e of catalog.liveries.filter(e => e.bodyID)) {
    const reg = registrationSlots(e)
    assert.equal(reg.version, 1)
    assert.deepEqual(reg.slots['body.left'].rect, e.bodyID.left)
    assert.deepEqual(reg.slots['body.right'].rect, e.bodyID.right)
    assert.equal(reg.backing, 'auto')
  }
  // Older records with only bodyID read the same way.
  const old = { bodyID: { left: [0.1, 0.2, 0.3, 0.4] } }
  assert.deepEqual(registrationSlots(old).slots['body.left'].rect, [0.1, 0.2, 0.3, 0.4])
  assert.deepEqual(registrationFromBodyID(old.bodyID).slots['body.left'].rect, [0.1, 0.2, 0.3, 0.4])
})

test('text on plain base: a scheme color that reaches 4.5, no panel', () => {
  const s = chooseRegistrationStyle({ colors: key, shares: only('base') })
  assert.equal(s.backing, 'none')
  assert.equal(s.textColor, KEY_COLORS.primary)
  assert.ok(s.contrast >= 4.5)
})

test('text over mixed paint: auto adds a panel when no color reaches 4.5; none keeps the best color', () => {
  const mixed = { primary: 0.5, accent: 0, base: 0.5, dominant: { primary: 0.5, accent: 0, base: 0.5 } }
  const auto = chooseRegistrationStyle({ colors: key, shares: mixed })
  assert.equal(auto.backing, 'panel')
  assert.equal(auto.panelColor, KEY_COLORS.base)
  assert.ok(contrastRatio(auto.textColor, KEY_COLORS.base) >= 4.5)
  const none = chooseRegistrationStyle({ colors: key, shares: mixed, backing: 'none' })
  assert.equal(none.backing, 'none')
  const best = Math.max(...[key.primary, key.accent, key.base, '#111111', '#FFFFFF'].map(c => worstContrast(c, key, mixed)))
  assert.equal(none.contrast, +best.toFixed(2))
  assert.equal(chooseRegistrationStyle({ colors: key, shares: only('base'), backing: 'panel' }).backing, 'panel')
})

test('dark base: light text; the textColor override wins', () => {
  const dark = { primary: '#F2C14E', accent: '#E76F51', base: '#14213D' }
  const s = chooseRegistrationStyle({ colors: dark, shares: only('base') })
  assert.ok(s.contrast >= 4.5)
  assert.ok(contrastRatio(s.textColor, dark.base) >= 4.5)
  assert.equal(chooseRegistrationStyle({ colors: dark, shares: only('base'), textColor: '#abcdef' }).textColor, '#ABCDEF')
  assert.throws(() => chooseRegistrationStyle({ colors: dark, shares: only('base'), backing: 'stripe' }))
  assert.deepEqual(BACKINGS, ['none', 'auto', 'panel'])
})

test('layout: letters keep their shape, the panel is the text plus 15% padding, all inside the slot', () => {
  const slot = { rect: [0.46, 0.23, 0.81, 0.73] }
  for (const text of ['N1', 'NAVIO', 'N123456AW']) {
    const l = layoutRegistration(slot, text)
    const pad = 0.15 * l.letterHeightPx
    assert.ok(Math.abs((l.text[1] - l.panel[1]) * 512 - pad) < 1e-6 && Math.abs((l.panel[2] - l.text[2]) * 2048 - pad) < 1e-6)
    assert.ok(l.panel[0] >= slot.rect[0] - 1e-9 && l.panel[2] <= slot.rect[2] + 1e-9 && l.panel[1] >= slot.rect[1] && l.panel[3] <= slot.rect[3])
    assert.ok(Math.abs(l.letterHeightPx - (l.text[3] - l.text[1]) * 512) < 1e-6)
    assert.ok(l.letterHeightPx <= 0.5 * 0.5 * 512 + 1e-9)
  }
  assert.ok(layoutRegistration(slot, 'N123456AW').letterHeightPx < layoutRegistration(slot, 'N1').letterHeightPx, 'long text shrinks to fit')
})
