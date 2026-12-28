#!/usr/bin/env node
/**
 * @file Generates each OSCAL release's DocBook mapping files and their readable tables, or with --check verifies that
 * the committed files are current, every decision is used, and every clash is recorded as open.
 */
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readFacts } from '../src/facts.mjs'
import { readDocBookSchema } from '../src/docbook-schema.mjs'
import { buildMapping } from '../src/mapping.mjs'
import { renderMapping } from '../src/render.mjs'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const check = process.argv.includes('--check')
const sha256 = (value) => createHash('sha256').update(value).digest('hex')
const read = (path) => readFile(join(ROOT, path), 'utf8')
const problems = []

const lock = JSON.parse(await read('sources.lock.json'))
const rng = await read(lock.docbook.path)
if (sha256(rng) !== lock.docbook.sha256) throw new Error(`${lock.docbook.path} does not match sources.lock.json`)
const schema = readDocBookSchema(rng)
const decisionsText = await read('decisions/decisions.json')
const decisions = JSON.parse(decisionsText)
const openText = await read('decisions/open.json')
const open = new Map(JSON.parse(openText).clashes.map((entry) => [entry.id, entry]))
const generator = []
for (const path of ['src/facts.mjs', 'src/docbook-schema.mjs', 'src/mapping.mjs', 'src/render.mjs', 'scripts/generate.mjs'])
  generator.push({ path, sha256: sha256(await read(path)) })

const used = new Set()
const seenClashes = new Set()
for (const release of lock.oscal) {
  const installed = JSON.parse(await read(`node_modules/${release.package}/package.json`))
  if (installed.version !== release.packageVersion) throw new Error(`${release.package} is ${installed.version}; sources.lock.json pins ${release.packageVersion}`)
  for (const model of release.models) {
    const { metadata } = await import(`${release.package}/${release.release}/${model}`)
    const facts = readFacts(metadata)
    const built = buildMapping({ facts, schema, decisions, open, release: release.release, model })
    for (const key of built.used) used.add(key)
    const mapping = {
      format: 'oscal-metaschema-docbook/1',
      inputs: {
        oscal: { release: release.release, package: release.package, packageVersion: release.packageVersion, model },
        docbook: { version: lock.docbook.version, sha256: lock.docbook.sha256 },
        decisions: { sha256: sha256(decisionsText), open: { sha256: sha256(openText) } },
        generator,
      },
      ...built.mapping,
      instanceRules: decisions.instanceRules,
      deferred: decisions.deferred,
    }
    for (const clash of mapping.clashes) {
      seenClashes.add(clash.id)
      if (!open.has(clash.id)) problems.push(`Unrecorded clash in ${release.release} ${model}: ${clash.id}: ${clash.detail}`)
    }
    const files = {
      [`mappings/${release.release}/${model}.json`]: `${JSON.stringify(mapping, null, 2)}\n`,
      [`mappings/${release.release}/${model}.md`]: renderMapping(mapping, open, decisions),
    }
    for (const [path, text] of Object.entries(files)) {
      if (check) {
        const current = await readFile(join(ROOT, path), 'utf8').catch(() => null)
        if (current !== text) problems.push(`${path} is not current: run npm run generate`)
      } else {
        await mkdir(join(ROOT, path, '..'), { recursive: true })
        await writeFile(join(ROOT, path), text)
        console.log(`wrote ${path}: ${mapping.counts.definitions} definitions, ${mapping.clashes.length} open clashes`)
      }
    }
  }
}
// Every recorded decision must apply somewhere, and every recorded clash must still occur.
for (const match of decisions.matches) if (!used.has(`${match.id}@${match.definition}`)) problems.push(`Decision ${match.id} for ${match.definition} applies to no definition`)
for (const entry of decisions.nameFields) if (!used.has(`name-field@${entry.definition}`)) problems.push(`Name field for ${entry.definition} applies to no definition`)
for (const entry of decisions.noMatch) if (!used.has(`no-match@${entry.definition ?? ''}#${entry.member ?? ''}`)) problems.push(`No-match record for ${entry.definition ?? ''}#${entry.member ?? ''} applies to no definition`)
for (const id of open.keys()) if (!seenClashes.has(id)) problems.push(`Recorded open clash no longer occurs: ${id}`)

if (problems.length) {
  for (const problem of problems) console.error(problem)
  process.exitCode = 1
} else if (check) console.log('Mappings are current; every decision applies and every clash is recorded.')
