#!/usr/bin/env node
// npm run catalog: rebuild liveries/catalog.json from the design folders and liveries/batches.json.
// (build and import do this for you; run it after editing a livery.json by hand.)
import { writeCatalog } from './lib/catalog-file.mjs'

const catalog = writeCatalog()
console.log(`catalog.json: ${catalog.liveries.length} designs in ${catalog.batches.length} batches`)
