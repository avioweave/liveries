// Tidying a design record on the way in: fix the family name and fill in the batch. Everything else is kept as
// delivered (original names in sourceName and sourceFile included); oddities are reported by validation, not fixed.

// The source zips were called "AeroWeave"; the family is AvioWeave. Keeps the letter case of each match.
export function fixFamilyName (text) {
  return String(text)
    .replace(/AEROWEAVE/g, 'AVIOWEAVE')
    .replace(/AeroWeave/g, 'AvioWeave')
    .replace(/Aeroweave/g, 'Avioweave')
    .replace(/aeroweave/g, 'avioweave')
}

function deepFix (value) {
  if (typeof value === 'string') return fixFamilyName(value)
  if (Array.isArray(value)) return value.map(deepFix)
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, deepFix(v)]))
  return value
}

const FIRST_KEYS = ['id', 'name', 'batch', 'collection', 'series', 'sourceName', 'sourceFile', 'version']

export function normalizeRecord (raw, { batch } = {}) {
  const record = deepFix(raw)
  delete record.folder
  record.batch = record.batch ?? batch
  const ordered = {}
  for (const key of FIRST_KEYS) if (record[key] !== undefined) ordered[key] = record[key]
  for (const [key, value] of Object.entries(record)) if (!(key in ordered)) ordered[key] = value
  return ordered
}

// A folder name for a design: "C01-Running-Stitch".
export function folderName (record) {
  const slug = String(record.name || '').normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_]+/g, '-')
  return slug ? `${record.id}-${slug}` : String(record.id)
}
