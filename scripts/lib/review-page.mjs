// The review page for the clean bodies: every design's before/after crop with its fill score, flagged ones first.
import fs from 'node:fs'
import path from 'node:path'

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))

export function writeReviewPage (file, results) {
  const sorted = [...results].sort((a, b) => Number(b.flagged) - Number(a.flagged) || a.score - b.score)
  const reviewed = sorted.filter(r => r.review).sort((a, b) => a.id.localeCompare(b.id))
  const flagged = sorted.filter(r => r.flagged && !r.review)
  const panels = r => r.fixed ? 'original, clean and fixed (left to right)' : 'original body on the left, clean body on the right'
  const note = r => r.review ? `<p class="note ${esc(r.review.outcome)}"><b>${esc(r.review.outcome)}</b> ${esc(r.review.note.replace(/^(kept|fixed|approved|revised): /, ''))}<br><i>Question: ${esc(r.review.question)}</i></p>` : ''
  const card = r => `<figure class="${r.review ? 'reviewed' : r.flagged ? 'flag' : ''}${r.fixed ? ' wide' : ''}">
  <img src="registration/${esc(r.id)}.webp" alt="${esc(r.id)} ${esc(r.name)}: ${panels(r)}" loading="lazy">
  <figcaption><b>${esc(r.id)} ${esc(r.name)}</b>${r.fixed ? ' <span class="fixed">original · clean · fixed</span>' : ''}${r.flagged && !r.review ? ' <span>needs a look</span>' : ''}<br>${note(r)}
  score ${r.score} · continuity ${r.continuity} · blank ${r.blank} · inside base ${r.insideBase} · overlay ${r.region.x1 - r.region.x0 + 1} x ${r.region.y1 - r.region.y0 + 1} px</figcaption>
</figure>`
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Clean bodies: registration area review</title>
<style>
body { font: 14px/1.45 system-ui, sans-serif; background: #10161f; color: #e6edf3; margin: 0 auto; max-width: 1900px; padding: 16px 24px; }
h1 { font-size: 22px; } h2 { font-size: 17px; margin-top: 28px; } p { max-width: 900px; color: #c9d1d9; }
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(440px, 1fr)); gap: 14px; }
figure { margin: 0; background: #1a2230; border: 1px solid #344255; border-radius: 8px; padding: 8px; }
figure.flag { border-color: #ffd166; } figure.reviewed { border-color: #58a6ff; } figure.wide { grid-column: span 2; }
.note { margin: 4px 0; font-size: 13px; color: #e6edf3; } .note.kept b { color: #7ee787; } .note.fixed b { color: #58a6ff; } .note.approved b { color: #d2a8ff; } .note.revised b { color: #ffa657; } .note i { color: #8b949e; }
figcaption span.fixed { color: #58a6ff; }
figure img { width: 100%; height: auto; display: block; border-radius: 4px; }
figcaption { margin-top: 6px; font-size: 12.5px; color: #c9d1d9; } figcaption span { color: #ffd166; font-weight: 600; }
code { color: #ffd166; }
</style></head><body>
<h1>Clean bodies: the pattern without the plain registration area</h1>
<p>Each body picture left a plain area for the registration with one base-colored shape drawn over the pattern.
The clean body leaves that shape out, so the pattern underneath shows; every pixel outside the shape's footprint is
unchanged. Left: original. Right: clean. Key colors.</p>
<p><b>Score</b> = continuity (border crossings where the paint 4 px outside the footprint matches the paint 4 px
inside, relative to the same measure on a border 12 px further out in untouched pattern; 1 = stripes carry on as
naturally as anywhere else) minus any <b>blank</b> excess over 0.2 (how much plainer the inside is than a ring
around it). Flagged when continuity &lt; 0.9 or blank &gt; 0.35.</p>
<h2>Reviewed by Lewis: ${reviewed.length}</h2>
<p>Notes from <code>liveries/clean-body-review.json</code>. <b>kept</b>: the questioned feature also appears where the
art was always visible, so the clean body keeps it. <b>fixed</b>: corrected by the design's
<code>body.clean-fix.svg</code>, which is clipped to the old plain area; those cards show original, clean (before the
fix) and fixed. <b>revised</b>: the design itself was changed (a new revision, see its livery.json). <b>approved</b>: no change needed.</p>
${reviewed.length ? `<div class="grid">${reviewed.map(card).join('\n')}</div>` : '<p>None yet.</p>'}
<h2>Needs a look: ${flagged.length} of ${results.length}</h2>
${flagged.length ? `<div class="grid">${flagged.map(card).join('\n')}</div>` : '<p>None.</p>'}
<h2>All designs, lowest score first</h2>
<div class="grid">${sorted.filter(r => !r.flagged && !r.review).map(card).join('\n')}</div>
</body></html>
`
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, html)
  fs.writeFileSync(path.join(path.dirname(file), 'registration.json'), JSON.stringify(sorted, null, 1) + '\n')
}
