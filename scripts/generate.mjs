#!/usr/bin/env node
/**
 * @file Generates each OSCAL release's DocBook mapping files and their readable tables, and the reverse review of each,
 * or with --check verifies that the committed files are current, every decision is used, every clash is recorded as
 * open, each layer decides only what earlier layers left dangling and changes nothing they decided, every entry's SSSOM
 * record is valid, and the recorded review is complete and its claims hold.
 */
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readFacts, SUPPORTED_DATATYPES } from '../src/facts.mjs'
import { readDocBookSchema } from '../src/docbook-schema.mjs'
import { buildMapping, checkDecisions } from '../src/mapping.mjs'
import { renderMapping } from '../src/render.mjs'
import { readTitlePages } from '../src/docbook-xsl.mjs'
import { buildReview } from '../src/review.mjs'
import { renderReview } from '../src/render-review.mjs'
import { checkEntries, checkLayers, layerSummary, mergeDecisions, readJustifications } from '../src/layers.mjs'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const check = process.argv.includes('--check')
const sha256 = (value) => createHash('sha256').update(value).digest('hex')
const read = (path) => readFile(join(ROOT, path), 'utf8')
const problems = []

const lock = JSON.parse(await read('sources.lock.json'))
const rng = await read(lock.docbook.path)
if (sha256(rng) !== lock.docbook.sha256) throw new Error(`${lock.docbook.path} does not match sources.lock.json`)
const schema = readDocBookSchema(rng)
const xsl = await read(lock.docbookXsl.path)
if (sha256(xsl) !== lock.docbookXsl.sha256) throw new Error(`${lock.docbookXsl.path} does not match sources.lock.json`)
const titlePages = readTitlePages(xsl)
const reviewText = await read('decisions/review.json')
const review = JSON.parse(reviewText)
const sssomSchema = await read(lock.sssom.path)
if (sha256(sssomSchema) !== lock.sssom.sha256) throw new Error(`${lock.sssom.path} does not match sources.lock.json`)
const justifications = readJustifications(sssomSchema)
const registerText = await read('decisions/decisions.json')
const register = JSON.parse(registerText)
const fallbackText = await read(register.fallback.file)
const layerTexts = await Promise.all(register.layers.map((layer) => read(layer.file)))
const sources = { register, fallback: JSON.parse(fallbackText), layers: layerTexts.map((text) => JSON.parse(text)) }
const decisions = mergeDecisions(sources)
const openText = await read('decisions/open.json')
const open = new Map(JSON.parse(openText).clashes.map((entry) => [entry.id, entry]))
const decisionInputs = {
  register: { path: 'decisions/decisions.json', sha256: sha256(registerText) },
  fallback: { path: register.fallback.file, sha256: sha256(fallbackText) },
  layers: register.layers.map((layer, index) => ({ layer: layer.id, name: layer.name, path: layer.file, sha256: sha256(layerTexts[index]) })),
  open: { path: 'decisions/open.json', sha256: sha256(openText) },
}
for (const problem of checkEntries(decisions, { justifications, review, standards: lock.standards })) problems.push(problem)
const generator = []
for (const path of ['src/facts.mjs', 'src/docbook-schema.mjs', 'src/mapping.mjs', 'src/layers.mjs', 'src/render.mjs', 'scripts/generate.mjs'])
  generator.push({ path, sha256: sha256(await read(path)) })
const reviewGenerator = [...generator]
for (const path of ['src/docbook-xsl.mjs', 'src/review.mjs', 'src/render-review.mjs']) reviewGenerator.push({ path, sha256: sha256(await read(path)) })
const resolvedTargets = new Set()
const scopedItems = new Set()

const used = new Set()
const seenClashes = new Set()
const treatedClashes = new Set()
for (const release of lock.oscal) {
  const installed = JSON.parse(await read(`node_modules/${release.package}/package.json`))
  if (installed.version !== release.packageVersion) throw new Error(`${release.package} is ${installed.version}; sources.lock.json pins ${release.packageVersion}`)
  for (const model of release.models) {
    const { metadata } = await import(`${release.package}/${release.release}/${model}`)
    const facts = readFacts(metadata)
    for (const problem of checkDecisions(decisions, schema, facts, SUPPORTED_DATATYPES)) if (!problems.includes(problem)) problems.push(problem)
    // Build with layer 1, layers 1 and 2, then all layers, and check each layer against the ones before it.
    const lower = register.layers.slice(0, -1).map((_, index) => buildMapping({ facts, schema, decisions: mergeDecisions(sources, index + 1), release: release.release, model }).mapping)
    const built = buildMapping({ facts, schema, decisions, release: release.release, model })
    for (const key of built.used) used.add(key)
    for (const problem of checkLayers([...lower, built.mapping])) problems.push(`${release.release} ${model}: ${problem}`)
    const mapping = {
      format: 'oscal-metaschema-docbook/1',
      inputs: {
        oscal: { release: release.release, package: release.package, packageVersion: release.packageVersion, model },
        docbook: { version: lock.docbook.version, sha256: lock.docbook.sha256 },
        decisions: decisionInputs,
        sssom: { version: lock.sssom.version, sha256: lock.sssom.sha256 },
        generator,
      },
      principle: decisions.principle.text,
      kinds: decisions.kinds,
      layers: { order: register.layers.map(({ id, name, sources: from }) => ({ id, name, sources: from })), rule: register.layering, predicates: register.predicates.rule, summary: layerSummary(built.mapping, decisions) },
      sssom: {
        mapping_set_id: `https://github.com/dmblack/oscal-metaschema-docbook/blob/main/mappings/${release.release}/${model}.json`,
        license: 'https://opensource.org/license/mit',
        mapping_tool: 'https://github.com/dmblack/oscal-metaschema-docbook',
        subject_source: `OSCAL ${release.release} ${model} model`, subject_source_version: release.release,
        object_source: 'DocBook 5.0', object_source_version: lock.docbook.version,
      },
      ...built.mapping,
      instanceRules: decisions.instanceRules,
      deferred: decisions.deferred,
    }
    for (const clash of mapping.clashes) {
      seenClashes.add(clash.id)
      if (typeof clash.provisional?.layer === 'number') treatedClashes.add(clash.id)
      if (!open.has(clash.id)) problems.push(`Unrecorded clash in ${release.release} ${model}: ${clash.id}: ${clash.detail}`)
    }
    const reviewed = buildReview({ facts, schema, titlePages, mapping, review, decisions })
    for (const problem of reviewed.problems) if (!problems.includes(problem)) problems.push(problem)
    for (const key of reviewed.resolved) resolvedTargets.add(key)
    for (const item of reviewed.scoped) scopedItems.add(item)
    const reviewFile = {
      format: 'oscal-metaschema-docbook-review/1',
      inputs: {
        oscal: mapping.inputs.oscal,
        docbook: mapping.inputs.docbook,
        docbookXsl: { version: lock.docbookXsl.version, sha256: lock.docbookXsl.sha256 },
        decisions: decisionInputs,
        review: { sha256: sha256(reviewText) },
        mapping: { path: `mappings/${release.release}/${model}.json` },
        generator: reviewGenerator,
      },
      ...reviewed.review,
    }
    const files = {
      [`mappings/${release.release}/${model}.json`]: `${JSON.stringify(mapping, null, 2)}\n`,
      [`mappings/${release.release}/${model}.md`]: renderMapping(mapping, open, decisions),
      [`review/${release.release}/${model}.json`]: `${JSON.stringify(reviewFile, null, 2)}\n`,
      [`review/${release.release}/${model}.md`]: renderReview(reviewFile),
    }
    for (const [path, text] of Object.entries(files)) {
      if (check) {
        const current = await readFile(join(ROOT, path), 'utf8').catch(() => null)
        if (current !== text) problems.push(`${path} is not current: run npm run generate`)
      } else {
        await mkdir(join(ROOT, path, '..'), { recursive: true })
        await writeFile(join(ROOT, path), text)
        console.log(path.startsWith('review/') ? `wrote ${path}: ${reviewFile.scope.length} items in scope, ${reviewFile.proposals.length} proposals`
          : `wrote ${path}: ${mapping.counts.definitions} definitions, ${mapping.clashes.length} open clashes, slots by layer ${JSON.stringify(mapping.layers.summary.slots)}`)
      }
    }
  }
}
// Every recorded decision must apply somewhere, and every recorded clash must still occur.
for (const match of decisions.matches) if (!used.has(`${match.id}@${match.definition}`)) problems.push(`Decision ${match.id} for ${match.definition} applies to no definition`)
for (const entry of decisions.nameFields) if (!used.has(`name-field@${entry.definition}`)) problems.push(`Name field for ${entry.definition} applies to no definition`)
for (const entry of decisions.noMatch) if (!used.has(`no-match@${entry.definition ?? ''}#${entry.member ?? ''}`)) problems.push(`No-match record for ${entry.definition ?? ''}#${entry.member ?? ''} applies to no definition`)
for (const id of open.keys()) if (!seenClashes.has(id)) problems.push(`Recorded open clash no longer occurs: ${id}`)
for (const t of decisions.clashTreatments) if (!treatedClashes.has(t.clash)) problems.push(`Layer ${t.layer} treatment for clash ${t.clash} applies to no clash`)
// Every recorded proposal target must exist, and every recorded finding item be in scope, in at least one model.
for (const p of review.proposals) for (const t of p.oscal) if (!resolvedTargets.has(JSON.stringify(t))) problems.push(`Review proposal ${p.id} names a target no model has: ${JSON.stringify(t)}`)
for (const n of review.noEquivalent) for (const item of n.items) if (!scopedItems.has(item)) problems.push(`Review finding ${n.id} names ${item}, which no model has in scope`)
// An accepted proposal is recorded as a layer 3 decision that names it, and a decision names only an accepted proposal.
const named = new Set([...decisions.matches, ...decisions.nameFields, ...decisions.general, ...decisions.clashTreatments].map((d) => d.review).filter(Boolean))
for (const p of review.proposals) if (p.status === 'accepted' && !named.has(p.id)) problems.push(`Review proposal ${p.id} is accepted but no decision records it`)
for (const id of named) if (review.proposals.find((p) => p.id === id)?.status !== 'accepted') problems.push(`A decision names review proposal ${id}, which is not accepted`)
const proposalIds = review.proposals.map((p) => p.id)
if (new Set(proposalIds).size !== proposalIds.length) problems.push('Review proposal ids are not unique')

if (problems.length) {
  for (const problem of problems) console.error(problem)
  process.exitCode = 1
} else if (check) console.log('Mappings and reviews are current; every decision applies, every clash is recorded, each layer decides only what was dangling, and the review is complete.')
