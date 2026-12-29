import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { promisify } from 'node:util'
import { expandTarget, parseSteps, parseTargetPath, readFacts, SUPPORTED_DATATYPES } from '../src/facts.mjs'
import { readDocBookSchema } from '../src/docbook-schema.mjs'
import { readTitlePages } from '../src/docbook-xsl.mjs'
import { buildMapping, checkDecisions } from '../src/mapping.mjs'
import { buildReview, lexicalCandidates } from '../src/review.mjs'
import { checkEntries, checkLayers, derivePredicate, mergeDecisions, readJustifications, slots } from '../src/layers.mjs'

const ROOT = new URL('../', import.meta.url)
const lock = JSON.parse(await readFile(new URL('sources.lock.json', ROOT), 'utf8'))
const schema = readDocBookSchema(await readFile(new URL(lock.docbook.path, ROOT), 'utf8'))
const readJson = async (path) => JSON.parse(await readFile(new URL(path, ROOT), 'utf8'))
const register = await readJson('decisions/decisions.json')
const sources = { register, fallback: await readJson(register.fallback.file), layers: await Promise.all(register.layers.map((layer) => readJson(layer.file))) }
const decisions = mergeDecisions(sources)
const justifications = readJustifications(await readFile(new URL(lock.sssom.path, ROOT), 'utf8'))
const review = JSON.parse(await readFile(new URL('decisions/review.json', ROOT), 'utf8'))
const titlePages = readTitlePages(await readFile(new URL(lock.docbookXsl.path, ROOT), 'utf8'))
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
  // Its clash treatment places a value in a biblioentry, which this change removes.
  changed.clashTreatments = changed.clashTreatments.filter((t) => !t.clash.includes('assembly:rlink#'))
  const { mapping } = buildMapping({ facts: await load('component'), schema, decisions: changed, release: release.release, model: 'component' })
  assert.ok(mapping.clashes.some((clash) => clash.kind === 'placement' && clash.detail.includes('link')), JSON.stringify(mapping.clashes.map((c) => c.id)))
})

test('the committed mappings are current', async () => {
  await promisify(execFile)(process.execPath, ['scripts/generate.mjs', '--check'], { cwd: ROOT })
})

test('a clash treatment DocBook does not allow is rejected', async () => {
  const changed = structuredClone(decisions)
  changed.clashTreatments.find((t) => t.clash === 'placement:oscal-metadata:assembly:back-matter/assembly:resource#props').treatment = { element: 'variablelist' }
  await assert.rejects(async () => buildMapping({ facts: await load('component'), schema, decisions: changed, release: release.release, model: 'component' }), /biblioentry cannot contain variablelist/u)
})

test('layers: without layer 3, its items take the fallback', async () => {
  const facts = await load('ssp')
  const { mapping } = buildMapping({ facts, schema, decisions: mergeDecisions(sources, 1), release: release.release, model: 'ssp' })
  const protocol = mapping.definitions.find((d) => d.id === 'oscal-implementation-common:assembly:protocol')
  assert.equal(protocol.flags.find((f) => f.name === 'name').value.rule, 'general.scalar')
  assert.ok(protocol.clashes.some((c) => c.kind === 'name-field'))
  const link = mapping.definitions.find((d) => d.id === 'oscal-metadata:assembly:back-matter/assembly:resource/assembly:rlink')
  assert.equal(link.flags.find((f) => f.name === 'href').value.rule, 'general.scalar')
  // The order rule is the fallback's, so it applies at every layer.
  assert.ok(mapping.clashes.filter((c) => c.kind === 'order').every((c) => c.provisional?.layer === 'fallback'))
})

test('layers: a later layer may not decide what an earlier layer decided', async () => {
  const facts = await load('ssp')
  const changed = structuredClone(sources)
  // A layer 3 match for the resource, which layer 1 already maps to biblioentry.
  changed.layers[2].matches.push({ id: 'match.test-resource', kind: 'semantic', definition: 'oscal-metadata:assembly:back-matter/assembly:resource', docbook: 'section', why: 'test',
    sssom: { predicate_id: 'skos:mappingRelation', mapping_justification: 'semapv:ManualMappingCuration' } })
  const builds = [1, 2, 3].map((upTo) => buildMapping({ facts, schema, decisions: mergeDecisions(changed, upTo), release: release.release, model: 'ssp' }).mapping)
  const problems = checkLayers(builds)
  const id = 'oscal-metadata:assembly:back-matter/assembly:resource'
  assert.ok(problems.includes(`${id}: layer 1 decided it, but a later layer changes it`), problems.join('\n'))
  assert.ok(problems.includes(`${id}: layer 3 decides it, but layer 1 already had`), problems.join('\n'))
  assert.deepEqual(checkLayers([1, 2, 3].map((upTo) => buildMapping({ facts, schema, decisions: mergeDecisions(sources, upTo), release: release.release, model: 'ssp' }).mapping)), [])
  assert.equal(slots(builds[2]).get(`${id}#title`).layer, 3)
})

test('SSSOM: justifications come from the pinned schema, and each record is checked', () => {
  assert.equal(justifications.length, 9)
  assert.ok(justifications.includes('semapv:LexicalMatching') && !justifications.includes('semapv:BackgroundKnowledgeBasedMatching'))
  assert.deepEqual(checkEntries(decisions, { justifications, review, standards: lock.standards }), [])
  const changed = structuredClone(decisions)
  changed.general.find((r) => r.id === 'general.own-uuid').sssom.mapping_justification = 'semapv:Guessing'
  changed.matches.find((r) => r.id === 'match.bibliography').sssom.predicate_id = 'skos:exactMatch'
  changed.matches.find((r) => r.id === 'match.protocol-name').sssom.predicate_id = 'skos:closeMatch'
  delete changed.matches.find((r) => r.id === 'match.resource-title').sssom.reviewer_label
  changed.general.find((r) => r.id === 'general.root').sssom = { predicate_id: 'skos:exactMatch', mapping_justification: 'semapv:ManualMappingCuration' }
  const bibliography = changed.matches.find((r) => r.id === 'match.bibliography')
  changed.matches.push({ ...bibliography, id: 'match.test', layer: 2, sssom: { ...bibliography.sssom, predicate_id: 'skos:broadMatch' } })
  const problems = checkEntries(changed, { justifications, review, standards: lock.standards })
  for (const expected of [
    'general.own-uuid: justification semapv:Guessing is not one SSSOM 1.0.0 allows',
    'match.bibliography: without recorded answers an entry makes no claim about the kind of match',
    "match.protocol-name: review proposal protocol-name-systemitem's answers give skos:exactMatch, not skos:closeMatch",
    'match.resource-title: a reviewed entry names its reviewer and date',
    'Fallback rule general.root carries an SSSOM record',
    'Layer 2 matches entry match.test names no standards source',
    'is both skos:exactMatch and skos:',
  ]) assert.ok(problems.some((p) => p.includes(expected)), `${expected}\n${problems.join('\n')}`)
  assert.equal(derivePredicate({ meaning: { answer: 'partly' }, context: { answer: 'yes' }, content: { answer: 'yes' }, preservation: { answer: 'yes' } }), 'skos:closeMatch')
  assert.equal(derivePredicate({ meaning: { answer: 'yes' }, context: { answer: 'yes' }, content: { answer: 'yes' }, preservation: { answer: 'partly' } }), null)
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

test('allowed-values targets: groups and unions expand, predicates are kept as written', () => {
  assert.deepEqual(expandTarget('a/(b|c)/@x'), ['a/b/@x', 'a/c/@x'])
  assert.deepEqual(expandTarget("(.|s|.//b)/prop[@name='a/b']/@name"), ["./prop[@name='a/b']/@name", "s/prop[@name='a/b']/@name", ".//b/prop[@name='a/b']/@name"])
  const steps = parseSteps(".//b/prop[has-oscal-namespace('http://x/y') and @name='type']/@value")
  assert.deepEqual(steps.map((step) => [step.name, step.descendant]), [['.', false], ['b', true], ['prop', false], ['@value', false]])
  assert.deepEqual(steps[2].predicates, ["has-oscal-namespace('http://x/y') and @name='type'"])
  assert.equal(parseSteps('a + b'), null)
})

test('allowed values: each value keeps its NIST description, and allow-other is read', async () => {
  const facts = await load('ssp')
  const types = facts.allowedValues.find((a) => a.id === 'oscal-back-matter-resource-prop-type-values')
  assert.equal(types.context, 'oscal-metadata:assembly:back-matter/assembly:resource')
  assert.equal(types.allowOther, false)
  assert.equal(types.values.length, 24)
  assert.match(types.values.find((v) => v.value === 'law').description, /applicable law/u)
  assert.deepEqual(types.paths[0].selects, [{ definition: 'oscal-metadata:assembly:property', flag: 'value' }])
  const roles = facts.allowedValues.find((a) => a.id === 'oscal-metadata-responsible-party-role-ids')
  assert.equal(roles.allowOther, true)
  // NIST's action constraints target ./system and ./type, which are flags of action, so they select nothing.
  const action = facts.allowedValues.filter((a) => a.context === 'oscal-metadata:assembly:action' && a.target.startsWith('./'))
  assert.equal(action.length, 2)
  for (const a of action) assert.deepEqual(a.paths[0].selects, [])
})

test('DocBook schema: attribute values, attribute documentation and classes', () => {
  assert.match(schema.elements.get('systemitem').values.get('class').get('ipaddress'), /IP address/u)
  assert.match(schema.elements.get('bibliorelation').values.get('type').get('replaces'), /supersedes/u)
  assert.equal(schema.elements.get('section').attributeDocs.get('label'), 'Specifies an identifying string for presentation purposes')
  assert.deepEqual(schema.resolve('db.divisions'), ['part', 'reference'])
  assert.ok(schema.resolve('db.components').includes('article'))
  assert.throws(() => schema.resolve('db.nothing'), /no pattern/u)
})

test('DocBook XSL title pages: what prints on an article title page', () => {
  const article = titlePages.get('article')
  assert.ok(article.recto.includes('pubdate') && article.recto.includes('abstract'))
  assert.ok(!article.recto.includes('biblioid'))
  assert.deepEqual(titlePages.get('bibliography').recto, ['title', 'subtitle', 'itermset'])
})

test('decision checks: kinds, evidence and failed questions', async () => {
  const facts = await load('ssp')
  assert.deepEqual(checkDecisions(decisions, schema, facts, SUPPORTED_DATATYPES), [])
  const changed = structuredClone(decisions)
  changed.general.find((r) => r.id === 'general.root').kind = 'opinion'
  changed.matches.find((r) => r.id === 'match.bibliography').docbook = 'nothing'
  delete changed.noMatch[0].fails
  const problems = checkDecisions(changed, schema, facts, SUPPORTED_DATATYPES)
  assert.ok(problems.some((p) => p.includes('general.root has unknown kind opinion')), problems.join('\n'))
  assert.ok(problems.some((p) => p.includes('match.bibliography: the DocBook schema does not define nothing')), problems.join('\n'))
  assert.ok(problems.some((p) => p.includes('names no failed question')), problems.join('\n'))
})

test('lexical search: exact names and enumerated values', () => {
  assert.deepEqual(lexicalCandidates('set-parameter', schema), ['citetitle@pubwork=set', 'parameter', 'replaceable@class=parameter', 'set'])
  assert.deepEqual(lexicalCandidates('remarks', schema), ['remark'])
  assert.deepEqual(lexicalCandidates('system-security-plan', schema), [])
})

test('review: false claims, unanswered candidates and uncovered items are problems', async () => {
  const facts = await load('ssp')
  const { mapping } = buildMapping({ facts, schema, decisions, release: release.release, model: 'ssp' })
  assert.deepEqual(buildReview({ facts, schema, titlePages, mapping, review, decisions }).problems, [])
  const changed = structuredClone(review)
  changed.proposals.find((p) => p.id === 'metadata-info').answers.content.allows.push(['info', 'section'])
  changed.proposals.find((p) => p.id === 'metadata-info').answers.processing.printed.push(['article', 'biblioid'])
  delete changed.proposals.find((p) => p.id === 'address-address').answers.context
  const finding = changed.noEquivalent.find((n) => n.id === 'control-implementation')
  finding.considered = finding.considered.filter((c) => c.docbook !== 'parameter')
  changed.noEquivalent.find((n) => n.id === 'shared-objects').items.splice(0, 1)
  const { problems } = buildReview({ facts, schema, titlePages, mapping, review: changed, decisions })
  for (const expected of [
    'claims DocBook allows section in info, but the schema does not',
    'claims DocBook XSL prints biblioid on the article title page, but its specification does not',
    'Review proposal address-address: no valid answer to context',
    'lexical candidate parameter for oscal-implementation-common:assembly:set-parameter is not answered',
    'oscal-metadata:assembly:metadata/assembly:role is in scope but has no proposal and no recorded finding',
  ]) assert.ok(problems.some((p) => p.includes(expected)), `${expected}\n${problems.join('\n')}`)
})

test('a value match keeps the entry and changes only the value element', async () => {
  const { mapping } = buildMapping({ facts: await load('ssp'), schema, decisions, release: release.release, model: 'ssp' })
  const protocol = mapping.definitions.find((d) => d.id === 'oscal-implementation-common:assembly:protocol')
  const name = protocol.flags.find((f) => f.name === 'name')
  assert.equal(name.as, 'entry')
  assert.deepEqual(name.value, { element: 'systemitem', class: 'protocol', rule: 'match.protocol-name' })
  assert.ok(protocol.treatments.some((t) => t.element === 'section' && t.title?.member === 'title'))
})

test('review: an accepted proposal must be found by the search and leave nothing over', async () => {
  const facts = await load('ssp')
  const { mapping } = buildMapping({ facts, schema, decisions, release: release.release, model: 'ssp' })
  const changed = structuredClone(review)
  changed.proposals.find((p) => p.id === 'metadata-info').status = 'accepted'
  changed.proposals.find((p) => p.id === 'address-address').status = 'accepted'
  const { problems } = buildReview({ facts, schema, titlePages, mapping, review: changed, decisions })
  assert.ok(problems.some((p) => p.includes('metadata-info: accepted, but info was not found by the name search')), problems.join('\n'))
  assert.ok(problems.some((p) => p.includes('address-address: accepted, but its preservation answer is not yes')), problems.join('\n'))
  assert.ok(!problems.some((p) => p.includes('address-address: accepted, but address was not found')), problems.join('\n'))
})

test('a uuid reference refers by identity after any index NIST declares; an own uuid does not', async () => {
  const { mapping } = buildMapping({ facts: await load('ssp'), schema, decisions, release: release.release, model: 'ssp' })
  const part = (suffix, name) => {
    const definition = mapping.definitions.find((d) => d.id.endsWith(suffix))
    return [...definition.flags, ...definition.members].find((p) => p.name === name)
  }
  const component = part('assembly:by-component', 'component-uuid')
  assert.deepEqual(component.references.map((r) => [r.identity, r.fragment, r.rule]), [['uuid', undefined, 'general.uuid-reference']])
  assert.equal(component.rule, 'general.uuid-reference')
  assert.equal(part('assembly:link', 'href').references[0].fragment, '#')
  assert.equal(part('assembly:by-component', 'uuid').rule, 'general.own-uuid')
  // The index NIST declares is tried first; identity comes last, for when the index finds no target.
  const party = part('assembly:responsible-role', 'party-uuid')
  assert.deepEqual(party.references.map((r) => r.index ?? r.identity), ['index-metadata-party-uuid', 'uuid'])
  assert.equal(party.rule, 'general.reference')
  // Without the rule, the values print as authored.
  const without = { ...decisions, general: decisions.general.filter((r) => r.id !== 'general.uuid-reference') }
  const before = buildMapping({ facts: await load('ssp'), schema, decisions: without, release: release.release, model: 'ssp' }).mapping
  const plain = before.definitions.find((d) => d.id.endsWith('assembly:by-component')).flags.find((f) => f.name === 'component-uuid')
  assert.equal(plain.references, undefined)
})

test('an assembly whose own uuid NIST requires prints as a section; one whose uuid is optional does not', async () => {
  const { mapping } = buildMapping({ facts: await load('ssp'), schema, decisions, release: release.release, model: 'ssp' })
  const treatments = (suffix) => mapping.definitions.find((d) => d.id.endsWith(suffix)).treatments
  for (const suffix of ['assembly:statement', 'assembly:by-component'])
    assert.deepEqual(treatments(suffix).map((t) => [t.when, t.element, t.rule]), [['always', 'section', 'general.identified-assembly']], suffix)
  // A property's uuid is optional, so properties stay flat records.
  assert.ok(!treatments('oscal-metadata:assembly:property').some((t) => t.rule === 'general.identified-assembly'))
  // A name field still decides first.
  assert.ok(!treatments('assembly:system-component').some((t) => t.rule === 'general.identified-assembly'))
})
