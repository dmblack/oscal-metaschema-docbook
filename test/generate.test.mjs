import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { promisify } from 'node:util'
import { parseTargetPath, readFacts } from '../src/facts.mjs'
import { readDocBookSchema } from '../src/docbook-schema.mjs'
import { buildMapping } from '../src/mapping.mjs'

const ROOT = new URL('../', import.meta.url)
const lock = JSON.parse(await readFile(new URL('sources.lock.json', ROOT), 'utf8'))
const schema = readDocBookSchema(await readFile(new URL(lock.docbook.path, ROOT), 'utf8'))
const decisions = JSON.parse(await readFile(new URL('decisions/decisions.json', ROOT), 'utf8'))
const [release] = lock.oscal
const load = async (model) => readFacts((await import(`${release.package}/${release.release}/${model}`)).metadata)

test('target paths: descendant steps, unions and predicates', () => {
  assert.deepEqual(parseTargetPath('.'), { steps: [] })
  assert.deepEqual(parseTargetPath('.//x').steps, [{ names: ['x'], descendant: true, predicate: false }])
  assert.deepEqual(parseTargetPath('a/(b|c)').steps[1].names, ['b', 'c'])
  assert.equal(parseTargetPath('./a[@x="1"]/b').steps[0].predicate, true)
  assert.equal(parseTargetPath('a + b'), null)
})

test('DocBook schema: content models come from the RELAX NG schema', () => {
  assert.ok(schema.elements.size > 300)
  const bibliography = schema.elements.get('biblioentry')
  assert.ok(bibliography.children.has('abstract'))
  assert.ok(!bibliography.children.has('variablelist'))
  assert.ok(!schema.elements.get('abstract').children.has('itemizedlist'))
  assert.ok(schema.elements.get('section').attributes.has('label'))
})

for (const model of release.models) {
  test(`${model}: every definition has a treatment that names a DocBook element or its carrier`, async () => {
    const { mapping } = buildMapping({ facts: await load(model), schema, decisions, release: release.release, model })
    assert.ok(mapping.definitions.length > 20)
    for (const definition of mapping.definitions) {
      assert.ok(definition.treatments.length, definition.id)
      for (const t of definition.treatments) assert.ok(t.element ? schema.elements.has(t.element) : t.carriedBy, `${definition.id} ${t.rule}`)
    }
  })
}

test('a decision that places an element where DocBook forbids it is reported as a clash', async () => {
  const changed = structuredClone(decisions)
  const link = changed.matches.find((match) => match.id === 'match.resource-link')
  delete link.carriedBy
  link.docbook = 'link'
  const { mapping } = buildMapping({ facts: await load('component'), schema, decisions: changed, release: release.release, model: 'component' })
  assert.ok(mapping.clashes.some((clash) => clash.kind === 'placement' && clash.detail.includes('link')), JSON.stringify(mapping.clashes.map((c) => c.id)))
})

test('the committed mappings are current', async () => {
  await promisify(execFile)(process.execPath, ['scripts/generate.mjs', '--check'], { cwd: ROOT })
})

test('a provisional treatment DocBook does not allow is rejected', async () => {
  const id = 'placement:oscal-metadata:assembly:back-matter/assembly:resource#title'
  const open = new Map([[id, { id, provisional: { element: 'variablelist', why: 'test' } }]])
  await assert.rejects(async () => buildMapping({ facts: await load('component'), schema, decisions, open, release: release.release, model: 'component' }), /biblioentry cannot contain variablelist/u)
})

test('a value also printed in an element that holds only text is copied as literal text', async () => {
  const { mapping } = buildMapping({ facts: await load('ssp'), schema, decisions, release: release.release, model: 'ssp' })
  const metadata = mapping.definitions.find((definition) => definition.id === 'oscal-metadata:assembly:metadata')
  const published = metadata.members.find((member) => member.jsonKey === 'published')
  assert.equal(published.also.element, 'pubdate')
  assert.deepEqual(published.also.value, { text: 'literal', rule: 'general.also-literal' })
  assert.equal(schema.elements.get('pubdate').text, true)
  assert.ok(!schema.elements.get('pubdate').children.has('phrase'))
})
