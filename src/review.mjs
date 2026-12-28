/**
 * @file Builds one model's reverse review: DocBook's structure and vocabulary read back against the OSCAL definitions the
 * mapping leaves on a generic convention or in a clash.
 *
 * Everything quoted is generated: NIST's descriptions and allowed values from the OSCAL facts, DocBook's definitions and
 * content models from its schema, and what DocBook XSL prints on title pages from its title-page specification. The
 * recorded review (decisions/review.json) adds proposals and "no equivalent" findings. The review checks that:
 *
 * - every definition in scope is covered by a proposal for it or a recorded "no equivalent" finding;
 * - every DocBook element or attribute value that a lexical search finds for it is answered, by a proposal or as
 *   considered and failing a named compatibility question;
 * - every proposal answers all five compatibility questions;
 * - every allows, disallows, printed and notPrinted claim holds against the pinned schema and title-page specification.
 *
 * The lexical search is exact: a DocBook element name, or an enumerated attribute value, equal to a word of the OSCAL
 * name (or that word without a final "s"). It finds candidates; it cannot prove that no equivalent exists under another
 * name. That remains the recorded finding, which the review makes checkable by listing what was considered.
 */

const ANSWERS = new Set(['yes', 'no', 'partly', 'unknown'])
const STATUSES = new Set(['proposed', 'accepted', 'rejected'])

/** Words of an OSCAL name a lexical search uses: each hyphen-separated word of three or more letters, with and without a final s. */
export function searchWords(name) {
  return [...new Set(name.replace(/^@/u, '').split('-').flatMap((word) => [word, word.replace(/s$/u, '')]).filter((word) => word.length >= 3))]
}

/**
 * DocBook element names and enumerated attribute values equal to a word of an OSCAL name.
 * @returns {string[]} Candidates, as `element` or `element@attribute=value`, sorted.
 */
export function lexicalCandidates(name, schema) {
  const words = searchWords(name)
  const found = new Set()
  for (const [element, entry] of schema.elements) {
    if (words.includes(element)) found.add(element)
    for (const [attribute, values] of entry.values) for (const value of values.keys()) if (words.includes(value)) found.add(`${element}@${attribute}=${value}`)
  }
  return [...found].sort()
}

/** The schema's definition of an element or `element@attribute=value`, or undefined when the schema has no such thing. */
function docbookText(key, schema) {
  const match = /^([^@]+)(?:@([^=]+)=(.+))?$/u.exec(key)
  const entry = schema.elements.get(match[1])
  if (!entry) return undefined
  if (!match[2]) return entry.documentation
  return entry.values.get(match[2])?.get(match[3])
}

const keyOf = (docbook) => (docbook.attribute && docbook.value ? `${docbook.element}@${docbook.attribute}=${docbook.value}` : docbook.element)

/**
 * The definitions in review scope, and the parts in clashes: each as `definition` or `definition#part`, with why it is in scope.
 * A definition is in scope when every treatment it has comes from a general convention, or when it has its own clash.
 */
export function reviewScope(mapping) {
  const kinds = new Map(mapping.rules.map((rule) => [rule.id, rule.kind]))
  const items = new Map()
  const add = (item, entry) => {
    if (!items.has(item)) items.set(item, { item, definition: entry.definition, part: entry.part ?? null, generic: [], clashes: [] })
    const found = items.get(item)
    if (entry.generic) found.generic.push(...entry.generic.filter((rule) => !found.generic.includes(rule)))
    if (entry.clash) found.clashes.push(entry.clash)
  }
  for (const d of mapping.definitions) {
    if (d.treatments.length && d.treatments.every((t) => t.rule.startsWith('general.') && kinds.get(t.rule) === 'convention'))
      add(d.id, { definition: d.id, generic: d.treatments.map((t) => t.rule) })
  }
  for (const c of mapping.clashes) {
    if (!c.definition) continue
    const part = c.part ?? (c.kind === 'name-field' ? c.id.replace(/^.*#/u, '') : null)
    add(part ? `${c.definition}#${part}` : c.definition, { definition: c.definition, part, clash: c.id })
  }
  return [...items.values()].sort((a, b) => (a.item < b.item ? -1 : 1))
}

/**
 * Build one model's review.
 * @param {{facts: object, schema: object, titlePages: Map, mapping: object, review: object, decisions: object}} input - Inputs.
 * @returns {{review: object, problems: string[], resolved: Set<string>, scoped: Set<string>}} The review; its problems;
 *   the proposal targets and the scope items found in this model, for checks across models.
 */
export function buildReview({ facts, schema, titlePages, mapping, review, decisions }) {
  const problems = []
  const resolved = new Set()
  const questions = decisions.questions.map((q) => q.id)
  const byId = new Map(facts.definitions.map((d) => [d.id, d]))
  const allows = (parent, child) => schema.elements.get(parent)?.children.has(child) ?? false
  const prints = (element, info) => {
    const page = titlePages.get(element)
    return page ? [...page.recto, ...page.verso].includes(info) : false
  }

  /** Check an answer's or a considered entry's claims; return them with their verified results. */
  const claims = (where, entry) => {
    const out = []
    for (const [parent, child] of entry.allows ?? []) {
      if (!schema.elements.has(parent) || !schema.elements.has(child)) problems.push(`${where}: no DocBook element ${schema.elements.has(parent) ? child : parent}`)
      else if (!allows(parent, child)) problems.push(`${where}: claims DocBook allows ${child} in ${parent}, but the schema does not`)
      out.push({ claim: 'allows', parent, child })
    }
    for (const [parent, child] of entry.disallows ?? []) {
      if (allows(parent, child)) problems.push(`${where}: claims DocBook does not allow ${child} in ${parent}, but the schema does`)
      out.push({ claim: 'disallows', parent, child })
    }
    for (const [element, info] of entry.printed ?? []) {
      if (!prints(element, info)) problems.push(`${where}: claims DocBook XSL prints ${info} on the ${element} title page, but its specification does not`)
      out.push({ claim: 'printed', element, info })
    }
    for (const [element, info] of entry.notPrinted ?? []) {
      if (!titlePages.has(element)) problems.push(`${where}: DocBook XSL has no ${element} title page`)
      else if (prints(element, info)) problems.push(`${where}: claims DocBook XSL does not print ${info} on the ${element} title page, but its specification does`)
      out.push({ claim: 'notPrinted', element, info })
    }
    return out
  }
  const considered = (where, list) => (list ?? []).map((entry) => {
    const text = docbookText(entry.docbook, schema)
    if (text === undefined) problems.push(`${where}: considers ${entry.docbook}, which the DocBook schema does not define`)
    if (!entry.fails?.length) problems.push(`${where}: considers ${entry.docbook} without naming a failed question`)
    for (const q of entry.fails ?? []) if (!questions.includes(q)) problems.push(`${where}: unknown question ${q}`)
    return { docbook: entry.docbook, definition: text ?? null, fails: entry.fails ?? [], note: entry.note, verified: claims(`${where} ${entry.docbook}`, entry) }
  })

  /** Resolve one proposal target against this model's facts, or null when the model lacks it. */
  const target = (t) => {
    if (t.described) {
      const flags = []
      for (const d of facts.definitions) for (const f of d.flags ?? []) if (f.definition.description?.includes(t.described)) flags.push({ definition: d.id, flag: f.name, text: f.definition.description })
      return flags.length ? { described: t.described, flags } : null
    }
    if (t.allowedValues) {
      const found = facts.allowedValues.find((a) => a.id === t.allowedValues && a.context === t.context)
      if (!found) return null
      const values = t.values.map((value) => found.values.find((v) => v.value === value) ?? { value, missing: true })
      for (const v of values) if (v.missing) problems.push(`Allowed values ${t.allowedValues} in ${t.context} have no value ${v.value}`)
      return { allowedValues: t.allowedValues, context: t.context, target: found.target, allowOther: found.allowOther, values }
    }
    const definition = byId.get(t.definition)
    if (!definition) return null
    const part = t.member ? definition.members?.find((m) => m.jsonKey === t.member || m.name === t.member)?.definition
      : t.flag ? definition.flags?.find((f) => f.name === t.flag)?.definition : definition
    if (!part) { problems.push(`Proposal target ${t.definition} has no ${t.member ?? `@${t.flag}`}`); return null }
    return { definition: t.definition, ...(t.member && { member: t.member }), ...(t.flag && { flag: t.flag }), text: part.description }
  }
  const targetKey = (t) => JSON.stringify(t)
  const covers = (t) => (t.definition ? (t.member ? `${t.definition}#${t.member}` : t.flag ? `${t.definition}#@${t.flag}` : t.definition) : null)
  const definitionOf = (t) => t.definition ?? t.context?.replace(/\/flag:[^/]+$/u, '') ?? null

  const proposals = []
  for (const p of review.proposals) {
    const where = `Review proposal ${p.id}`
    if (!STATUSES.has(p.status)) problems.push(`${where}: unknown status ${p.status}`)
    const targets = []
    for (const t of p.oscal) { const found = target(t); if (found) { resolved.add(targetKey(t)); targets.push(found) } }
    if (!targets.length) continue
    const key = keyOf(p.docbook)
    const text = docbookText(key, schema)
    if (text === undefined) problems.push(`${where}: the DocBook schema does not define ${key}`)
    if (p.docbook.in && !allows(p.docbook.in, p.docbook.element)) problems.push(`${where}: DocBook does not allow ${p.docbook.element} in ${p.docbook.in}`)
    const answers = {}
    for (const q of questions) {
      const a = p.answers?.[q]
      if (!a || !ANSWERS.has(a.answer) || !a.note) { problems.push(`${where}: no valid answer to ${q}`); continue }
      answers[q] = { answer: a.answer, note: a.note, verified: claims(`${where} ${q}`, a) }
    }
    for (const q of Object.keys(p.answers ?? {})) if (!questions.includes(q)) problems.push(`${where}: unknown question ${q}`)
    // The acceptance rule: found by the name search for one of its targets, and nothing left over.
    const found = p.oscal.some((t) => {
      const names = [t.member, t.flag, t.definition && byId.get(t.definition)?.name, t.context && byId.get(definitionOf(t))?.name, ...(t.values ?? [])].filter(Boolean)
      return names.some((name) => lexicalCandidates(name, schema).includes(key))
    })
    if (p.status === 'accepted' && review.acceptance?.rule === 'found-by-search') {
      if (!found) problems.push(`${where}: accepted, but ${key} was not found by the name search for any of its targets`)
      for (const q of ['content', 'preservation']) if (p.answers?.[q]?.answer !== 'yes') problems.push(`${where}: accepted, but its ${q} answer is not yes`)
    }
    proposals.push({
      id: p.id, status: p.status, foundBySearch: found, oscal: targets, docbook: { ...p.docbook, definition: text ?? null }, ...(p.condition && { condition: p.condition }),
      answers, considered: considered(where, p.considered), why: p.why,
    })
  }

  const scope = reviewScope(mapping)
  const scoped = new Set(scope.map((s) => s.item))
  const noEquivalent = review.noEquivalent.map((n) => ({
    id: n.id, items: n.items.filter((item) => scoped.has(item)), reason: n.reason, considered: considered(`Review finding ${n.id}`, n.considered),
  })).filter((n) => n.items.length)

  // Coverage: each scope item covered, and each lexical candidate answered.
  const coverage = scope.map((s) => {
    const name = s.part ?? byId.get(s.definition).name
    const byProposal = review.proposals.filter((p) => p.oscal.some((t) => covers(t) === s.item)).map((p) => p.id)
    const byFinding = noEquivalent.filter((n) => n.items.includes(s.item)).map((n) => n.id)
    if (!byProposal.length && !byFinding.length) problems.push(`Review: ${s.item} is in scope but has no proposal and no recorded finding`)
    const related = review.proposals.filter((p) => p.oscal.some((t) => definitionOf(t) === s.definition))
    const candidates = lexicalCandidates(name, schema).map((candidate) => {
      const proposal = related.find((p) => keyOf(p.docbook) === candidate)
      if (proposal) return { docbook: candidate, answer: { proposal: proposal.id } }
      const inProposal = related.find((p) => p.considered?.some((c) => c.docbook === candidate))
      if (inProposal) return { docbook: candidate, answer: { considered: inProposal.id, fails: inProposal.considered.find((c) => c.docbook === candidate).fails } }
      const finding = noEquivalent.find((n) => n.items.includes(s.item) && n.considered.some((c) => c.docbook === candidate))
      if (finding) return { docbook: candidate, answer: { considered: finding.id, fails: finding.considered.find((c) => c.docbook === candidate).fails } }
      problems.push(`Review: lexical candidate ${candidate} for ${s.item} is not answered`)
      return { docbook: candidate, answer: null }
    })
    return { ...s, words: searchWords(name), candidates, proposals: byProposal, findings: byFinding }
  })

  const resolve = (pattern) => schema.resolve(pattern).map((element) => ({ element, documentation: schema.elements.get(element)?.documentation ?? null }))
  const classes = review.classes.map((c) => ({ pattern: c.pattern, why: c.why, elements: resolve(c.pattern) }))
  const structural = new Set([...review.structure, ...['db.divisions', 'db.components', 'db.navigation.components'].flatMap((p) => schema.resolve(p)), 'section', 'info'])
  const structure = review.structure.map((element) => ({
    element, documentation: schema.elements.get(element).documentation,
    contains: [...schema.elements.get(element).children].filter((child) => structural.has(child)).sort(),
  }))
  const pages = review.titlePages.map((element) => ({ element, ...titlePages.get(element) }))

  return {
    problems,
    resolved,
    scoped,
    review: {
      principle: decisions.principle.text,
      ...(review.acceptance && { acceptance: review.acceptance }),
      questions: decisions.questions,
      docbook: { classes, structure, titlePages: pages },
      scope: coverage,
      proposals,
      noEquivalent,
      allowedValues: facts.allowedValues,
    },
  }
}
