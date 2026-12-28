/**
 * @file The mapping's layers: merging the fallback and the layer files into the decisions one build applies, the SSSOM
 * record of each entry, and the checks that each layer decides only what earlier layers left dangling and changes
 * nothing they decided.
 *
 * Layer 1 (computed) rests on the OSCAL and DocBook definitions only; layer 2 (standards) on other sources; layer 3
 * (human) on a person's decision. The generic fallback is not a layer of decisions: it is what an item takes when no
 * layer decides it.
 */

/** The SKOS mapping properties, as SSSOM predicates (W3C SKOS Reference, 2009, section 10). */
export const SKOS_MAPPING = Object.freeze(['skos:mappingRelation', 'skos:closeMatch', 'skos:exactMatch', 'skos:broadMatch', 'skos:narrowMatch', 'skos:relatedMatch'])
/** SKOS S46: exactMatch is disjoint with broadMatch and relatedMatch, and so, by its note, with narrowMatch. */
const DISJOINT = Object.freeze([['skos:exactMatch', 'skos:broadMatch'], ['skos:exactMatch', 'skos:relatedMatch'], ['skos:exactMatch', 'skos:narrowMatch']])
const KEYS = Object.freeze(['general', 'matches', 'nameFields', 'noMatch', 'clashTreatments'])

/**
 * The mapping justifications SSSOM allows, read from its schema's pattern for mapping_justification.
 * @param {string} yaml - The SSSOM LinkML schema.
 * @returns {string[]} The allowed values, such as semapv:LexicalMatching.
 */
export function readJustifications(yaml) {
  const found = /^ {2}mapping_justification:\n(?: {4}.*\n)*? {4}pattern: "\^semapv:\(([^)]+)\)\$"/mu.exec(yaml)
  if (!found) throw new Error('The SSSOM schema gives no pattern for mapping_justification')
  return found[1].split('|').map((name) => `semapv:${name}`)
}

/**
 * The SKOS predicate a review proposal's answers support, by the register's rule.
 * @param {Record<string, {answer: string}>} answers - The proposal's answers to the compatibility questions.
 * @returns {string | null} skos:exactMatch, skos:closeMatch, or null when the answers support neither.
 */
export function derivePredicate(answers) {
  const answer = (q) => answers?.[q]?.answer
  if (['meaning', 'context', 'content', 'preservation'].every((q) => answer(q) === 'yes')) return 'skos:exactMatch'
  if (answer('content') === 'yes' && answer('preservation') === 'yes' && ['meaning', 'context'].every((q) => ['yes', 'partly'].includes(answer(q)))) return 'skos:closeMatch'
  return null
}

/**
 * Merge the register, the fallback and the first `upTo` layers into the decisions one build applies. Each entry is
 * marked with its layer: 'fallback', 1, 2 or 3.
 * @param {{register: object, fallback: object, layers: object[]}} sources - The decision files, parsed.
 * @param {number} [upTo] - How many layers to apply.
 * @returns {object} Decisions in the shape buildMapping reads.
 */
export function mergeDecisions({ register, fallback, layers }, upTo = layers.length) {
  const merged = {
    principle: register.principle, kinds: register.kinds, questions: register.questions, layers: register.layers, layering: register.layering,
    predicates: register.predicates, instanceRules: register.instanceRules, deferred: register.deferred,
    general: fallback.conventions.map((r) => ({ ...r, layer: 'fallback' })),
    fallbackClashes: fallback.clashes.map((r) => ({ ...r, layer: 'fallback' })),
    matches: [], nameFields: [], noMatch: [], clashTreatments: [],
  }
  layers.slice(0, upTo).forEach((file, index) => {
    for (const key of KEYS) merged[key].push(...(file[key] ?? []).map((entry) => ({ ...entry, layer: index + 1 })))
  })
  return merged
}

/**
 * Check every entry's layer and SSSOM record.
 * @param {object} decisions - All layers merged.
 * @param {{justifications: string[], review: object, standards: object[]}} context - SSSOM's allowed justifications, the
 *   recorded review, and the standards sources pinned in sources.lock.json.
 * @returns {string[]} Problems.
 */
export function checkEntries(decisions, { justifications, review, standards }) {
  const problems = []
  const name = (e) => e.id ?? e.clash ?? (e.definition ? `${e.definition}${e.member ? `#${e.member}` : ''}${e.field ? ` name field ${e.field}` : ''}` : `#${e.member}`)
  for (const r of [...decisions.general, ...decisions.fallbackClashes]) if (r.layer === 'fallback' && r.sssom) problems.push(`Fallback rule ${r.id} carries an SSSOM record: the fallback claims no equivalence`)
  const entries = KEYS.flatMap((key) => decisions[key].filter((e) => e.layer !== 'fallback').map((e) => ({ key, e })))
  for (const { key, e } of entries) {
    const s = e.sssom
    const what = `Layer ${e.layer} ${key} entry ${name(e)}`
    if (!s) { problems.push(`${what} has no SSSOM record`); continue }
    if (!SKOS_MAPPING.includes(s.predicate_id)) problems.push(`${what}: predicate ${s.predicate_id} is not a SKOS mapping property`)
    if (!justifications.includes(s.mapping_justification)) problems.push(`${what}: justification ${s.mapping_justification} is not one SSSOM 1.0.0 allows`)
    if (s.predicate_modifier !== undefined && s.predicate_modifier !== 'Not') problems.push(`${what}: predicate_modifier may only be Not`)
    if (key === 'noMatch' ? s.object_id !== 'sssom:NoTermFound' : s.object_id !== undefined) problems.push(`${what}: only a no-match record names sssom:NoTermFound, and every one does`)
    if (s.mapping_justification === 'semapv:MappingReview' && !(s.reviewer_label && /^\d{4}-\d{2}-\d{2}$/u.test(s.mapping_date ?? ''))) problems.push(`${what}: a reviewed entry names its reviewer and date`)
    if (e.layer === 1 && !['semapv:ManualMappingCuration', 'semapv:LexicalMatching'].includes(s.mapping_justification)) problems.push(`${what}: layer 1 entries are rules applied as written (manual curation) or name matches`)
    if (e.layer === 2 && !standards.some((source) => source.id === e.source)) problems.push(`${what} names no standards source pinned in sources.lock.json`)
    if (e.layer === 3 && !['semapv:ManualMappingCuration', 'semapv:MappingReview'].includes(s.mapping_justification)) problems.push(`${what}: layer 3 entries are manual curation or review`)
    if (e.review) {
      const proposal = review.proposals.find((p) => p.id === e.review)
      if (e.layer !== 3 || s.mapping_justification !== 'semapv:MappingReview') problems.push(`${what} records review proposal ${e.review}, so it is a reviewed layer 3 entry`)
      else if (proposal && derivePredicate(proposal.answers) !== s.predicate_id) problems.push(`${what}: review proposal ${e.review}'s answers give ${derivePredicate(proposal.answers)}, not ${s.predicate_id}`)
    } else if (!['skos:mappingRelation', 'skos:exactMatch'].includes(s.predicate_id) || (s.predicate_id === 'skos:exactMatch' && key !== 'noMatch'))
      problems.push(`${what}: without recorded answers an entry makes no claim about the kind of match (skos:mappingRelation)`)
  }
  // SKOS disjointness: one target cannot be both an exact match and a broad, narrow or related match.
  const byTarget = new Map()
  for (const { e } of entries) {
    if (!e.definition) continue
    const target = `${e.definition}#${e.member ?? e.flag ?? e.field ?? ''}`
    byTarget.set(target, [...(byTarget.get(target) ?? []), e.sssom?.predicate_id])
  }
  for (const [target, predicates] of byTarget) for (const [a, b] of DISJOINT) if (predicates.includes(a) && predicates.includes(b)) problems.push(`${target} is both ${a} and ${b}, which SKOS makes disjoint`)
  // A clash takes at most one treatment.
  const clashes = decisions.clashTreatments.map((t) => t.clash)
  for (const id of new Set(clashes)) if (clashes.filter((c) => c === id).length > 1) problems.push(`Clash ${id} has treatments in more than one entry`)
  return problems
}

const rank = (layer) => (layer === 'fallback' || layer === undefined ? 0 : layer)

/**
 * Each decidable slot of a mapping, with the layer that decided it and what it decided. A slot is a definition's
 * treatments, a flag or member's placement, the element its value prints in, or its also-copy. A reference's rule is
 * part of its slot; the element it prints as follows the target's treatment, so it is left out.
 * @param {object} mapping - A generated mapping.
 * @returns {Map<string, {layer: number, signature: string, clashed: boolean}>} Slots by key; layer 0 is the fallback.
 */
export function slots(mapping) {
  const layerOf = new Map(mapping.rules.map((r) => [r.id, rank(r.layer)]))
  const nameLayer = new Map(mapping.nameFields.map((n) => [n.definition, rank(n.layer)]))
  const out = new Map()
  const ruleLayer = (rule, definition) => (rule === 'general.named-assembly' ? nameLayer.get(definition) ?? 0 : layerOf.get(rule) ?? 0)
  const strip = (value) => JSON.stringify(value, (key, v) => (['clashes', 'provisional', 'value', 'also', 'flags'].includes(key) ? undefined
    : key === 'references' ? v.map((r) => ({ index: r.index, context: r.context, rule: r.rule })) : v))
  const put = (key, rules, decided, signature, clashed, definition) => {
    const layer = Math.max(0, ...rules.filter(Boolean).map((rule) => ruleLayer(rule, definition)))
    out.set(key, { layer, signature: decided ? signature : '', clashed })
  }
  const part = (key, p, definition) => {
    const clashed = Boolean(p.clashes?.length)
    put(key, [p.rule], true, strip(p), clashed, definition)
    if (p.value) put(`${key}=value`, [p.value.rule], true, JSON.stringify(p.value), clashed, definition)
    if (p.also) {
      put(`${key}+also`, [p.also.rule], true, strip(p.also), clashed, definition)
      if (p.also.value) put(`${key}+also=value`, [p.also.value.rule], true, JSON.stringify(p.also.value), clashed, definition)
    }
    for (const f of p.flags ?? []) part(`${key}@${f.name}`, f, definition)
  }
  for (const d of mapping.definitions) {
    const decided = d.treatments.filter((t) => ruleLayer(t.rule, d.id) > 0)
    put(d.id, d.treatments.map((t) => t.rule), true, strip(decided), Boolean(d.clashes?.length), d.id)
    for (const f of d.flags) part(`${d.id}@${f.name}`, f, d.id)
    for (const m of d.members) part(`${d.id}#${m.jsonKey}`, m, d.id)
  }
  return out
}

/**
 * Check builds of increasing layers against each other.
 * @param {object[]} builds - Mappings built with layers 1, 1–2 and 1–3, in that order.
 * @returns {string[]} Problems.
 */
export function checkLayers(builds) {
  const problems = []
  const all = builds.map(slots)
  const full = all.at(-1)
  // No layer changes what an earlier layer decided.
  all.slice(0, -1).forEach((lower, index) => {
    for (const [key, slot] of lower) {
      if (slot.layer === 0 || slot.layer > index + 1) continue
      const now = full.get(key)
      if (!now || now.layer !== slot.layer || now.signature !== slot.signature) problems.push(`${key}: layer ${slot.layer} decided it, but a later layer changes it`)
    }
  })
  // A layer decides only what earlier layers left dangling: the fallback's, or an item with an open clash.
  for (const [key, slot] of full) {
    if (slot.layer < 2) continue
    const before = all[slot.layer - 2].get(key)
    if (before && before.layer !== 0 && !before.clashed) problems.push(`${key}: layer ${slot.layer} decides it, but layer ${before.layer} already had`)
  }
  // A clash treatment settles a clash no earlier layer treated. The clash may not occur at all without the layer's own
  // decisions: a treatment then settles a consequence of its own layer.
  const final = builds.at(-1)
  const treated = final.clashes.filter((c) => typeof c.provisional?.layer === 'number')
  for (const c of treated) {
    if (c.provisional.layer < 2) continue
    const earlier = builds[c.provisional.layer - 2].clashes.find((b) => b.id === c.id)
    if (typeof earlier?.provisional?.layer === 'number') problems.push(`Clash ${c.id}: layer ${c.provisional.layer} treats it, but layer ${earlier.provisional.layer} already had`)
  }
  return problems
}

/**
 * A summary of where a mapping's decisions come from.
 * @param {object} mapping - A generated mapping (all layers).
 * @param {object} decisions - All layers merged.
 * @returns {object} Slot counts by layer, entry counts by layer, and the layer 3 entries not yet reviewed.
 */
export function layerSummary(mapping, decisions) {
  const counts = { fallback: 0, 1: 0, 2: 0, 3: 0 }
  for (const slot of slots(mapping).values()) counts[slot.layer || 'fallback'] += 1
  const entries = { 1: 0, 2: 0, 3: 0 }
  const unreviewed = []
  for (const key of KEYS) for (const e of decisions[key]) {
    if (e.layer === 'fallback') continue
    entries[e.layer] += 1
    if (e.layer === 3 && e.sssom?.mapping_justification !== 'semapv:MappingReview') unreviewed.push(e.id ?? e.clash ?? `${e.definition} name field ${e.field}`)
  }
  const treated = { fallback: 0, 1: 0, 2: 0, 3: 0 }
  for (const c of mapping.clashes) if (c.provisional) treated[c.provisional.layer] += 1
  return { slots: counts, entries, clashes: { open: mapping.clashes.length, treated, refused: mapping.clashes.filter((c) => !c.provisional && c.definition).length }, unreviewed: [...new Set(unreviewed)].sort() }
}
