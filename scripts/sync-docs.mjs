#!/usr/bin/env node
// npm run docs: copy each examples/ file into the docs code block marked with <!-- example: examples/<file> -->,
// so the documentation always shows code that the tests run. test/docs.test.mjs fails when they differ.
import fs from 'node:fs'
import path from 'node:path'
import { REPO } from './lib/catalog-file.mjs'

const MARKER = /<!-- example: (examples\/[\w.-]+) -->\n```js\n[\s\S]*?```/g

export function syncExamples (text) {
  return text.replace(MARKER, (match, file) => {
    const code = fs.readFileSync(path.join(REPO, file), 'utf8').replace(/\n$/, '')
    return `<!-- example: ${file} -->\n\`\`\`js\n${code}\n\`\`\``
  })
}

export const DOCS = ['README.md', 'docs/USING.md', 'docs/CREATING.md', 'docs/FORMAT.md']

if (import.meta.url === `file://${process.argv[1]}`) {
  for (const doc of DOCS) {
    const file = path.join(REPO, doc)
    if (!fs.existsSync(file)) continue
    const before = fs.readFileSync(file, 'utf8')
    const after = syncExamples(before)
    if (after !== before) { fs.writeFileSync(file, after); console.log(`updated ${doc}`) }
  }
}
