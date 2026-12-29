/**
 * @file Builds one model's OSCAL-to-DocBook mapping from its OSCAL facts, the DocBook schema and the recorded decisions.
 *
 * The generator applies decisions; it makes none. Every definition reachable from the model's root gets the
 * treatments the general rules and recorded matches give it, in the order a converter tries them, with the condition
 * under which each applies. Where a treatment would put an element where the DocBook schema does not allow it, or
 * where the rules leave a choice to a person, the mapping lists a clash instead of choosing.
 *
 * The decisions come in layers (see layers.mjs): a rule or match the build is not given does not apply, and the item
 * takes the fallback. An open clash may take a treatment from a layer (clashTreatments), and every order clash takes
 * the fallback's order rule. The mapping attaches each clash, with its treatment if any, to the definition or part it
 * concerns, as `provisional`, so that a converter can apply the treatment and report it, or refuse an instance that
 * reaches a clash without one. A treatment is checked against the DocBook schema like any other; the clash stays open.
 */

/** Block elements oscal-docbook renders markup-multiline content into (its markup rules). */
export const MARKUP_BLOCKS = Object.freeze(['para', 'bridgehead', 'itemizedlist', 'orderedlist', 'blockquote', 'programlisting', 'informaltable'])
/** Inline elements oscal-docbook renders markup-line content into (its markup rules). */
export const MARKUP_INLINES = Object.freeze(['emphasis', 'code', 'quote', 'subscript', 'superscript', 'link', 'inlinemediaobject'])
const TITLED = new Set(['article', 'section', 'biblioentry', 'bibliography'])
const UNTITLED = new Set(['varlistentry', 'seglistitem'])
/** Elements DocBook 5.0 allows after a section's or article's subsections. */
const AFTER_SECTIONS = new Set(['section', 'bibliography'])

/** The element that prints a scalar value of a datatype, by the general rules the build applies. */
function valueElement(datatype, active) {
  if ((datatype === 'uri' || datatype === 'uri-reference') && active.has('general.uri')) return { element: 'link', attribute: 'xlink:href', rule: 'general.uri' }
  if ((datatype === 'ip-v4-address' || datatype === 'ip-v6-address') && active.has('general.ip-address')) return { element: 'systemitem', class: 'ipaddress', rule: 'general.ip-address' }
  if (datatype === 'markup-line') return { element: 'phrase', markup: 'inline', rule: 'general.markup-line' }
  if (datatype === 'markup-multiline') return { element: 'para', markup: 'blocks', rule: 'general.multiline-entry' }
  return { element: 'phrase', role: datatype, rule: 'general.scalar' }
}

/**
 * Build one model's mapping.
 * @param {{facts: object, schema: {elements: Map}, decisions: object, release: string, model: string}} input - Inputs;
 *   `decisions` is the fallback and the layers the build applies, merged by mergeDecisions.
 * @returns {{mapping: object, used: Set<string>}} The mapping, and the decision keys it used.
 */
export function buildMapping({ facts, schema, decisions, release, model }) {
  const used = new Set()
  const active = new Set(decisions.general.map((rule) => rule.id))
  const valueOf = (datatype) => valueElement(datatype, active)
  const byId = new Map(facts.definitions.map((definition) => [definition.id, definition]))
  const decidedNameFields = new Map(decisions.nameFields.map((entry) => [entry.definition, entry.field]))
  /** Name fields applied provisionally: open name-field clashes whose layer treatment makes the field a name field. */
  const provisionalNameFields = new Map()
  for (const entry of decisions.clashTreatments) {
    const found = /^name-field:(.+)#(.+)$/u.exec(entry.clash)
    if (found && entry.treatment.nameField) provisionalNameFields.set(found[1], { field: found[2], clash: entry.clash, layer: entry.layer })
  }
  const nameFields = new Map([...decidedNameFields, ...[...provisionalNameFields].map(([id, entry]) => [id, entry.field])])
  const matchesFor = (definition, part = {}) => decisions.matches.filter((match) =>
    match.definition === definition.id && (match.member ?? null) === (part.member ?? null) && (match.flag ?? null) === (part.flag ?? null))
  const noMatchFor = (definition, member) => decisions.noMatch.find((entry) =>
    (entry.definition ? entry.definition === definition.id : true) && (entry.member ?? null) === (member ?? null) && (entry.definition || entry.member))
  const clashes = []
  const clash = (kind, definition, part, detail, extra = {}) => {
    const id = `${kind}:${definition.id}${part ? `#${part}` : ''}`
    if (!clashes.some((entry) => entry.id === id)) clashes.push({ id, kind, definition: definition.id, ...(part && { part }), detail, ...extra })
  }
  const allows = (parent, child) => schema.elements.get(parent)?.children.has(child) ?? false
  const carries = (element, attribute) => schema.elements.get(element)?.attributes.has(attribute) ?? false

  const assemblies = facts.definitions.filter((definition) => definition.kind === 'assembly')
  const repeated = new Set()
  for (const definition of assemblies) for (const member of definition.members) if (member.max > 1 && member.kind === 'assembly') repeated.add(member.definition.id)

  /** Assembly treatments that do not depend on other assemblies: root, matches, name fields. */
  const fixed = new Map()
  for (const definition of assemblies) {
    const treatments = []
    const matches = matchesFor(definition)
    const label = decisions.matches.find((match) => match.definition === definition.id && match.section)
    if (definition === facts.root) treatments.push({ when: 'always', element: 'article', rule: 'general.root' })
    else if (matches.length) for (const match of matches) {
      used.add(`${match.id}@${match.definition}`)
      treatments.push(match.carriedBy ? { when: 'always', element: null, carriedBy: match.carriedBy, rule: match.id } : { when: 'always', element: match.docbook, rule: match.id })
    }
    else if (label) { used.add(`${label.id}@${label.definition}`); treatments.push({ when: 'always', element: 'section', title: { formalName: definition.formalName }, label: { flag: label.flag }, rule: label.id }) }
    if (!treatments.length && nameFields.has(definition.id)) {
      const field = nameFields.get(definition.id)
      used.add(`name-field@${definition.id}`)
      if (!definition.members.some((member) => member.name === field && member.kind === 'field')) throw new Error(`Name field ${field} is not a field of ${definition.id}`)
      const required = definition.members.find((member) => member.name === field).min > 0
      const provisional = !decidedNameFields.has(definition.id) && provisionalNameFields.get(definition.id)?.clash
      treatments.push({ when: required ? 'always' : 'name-field-present', element: 'section', title: { member: field }, rule: 'general.named-assembly', ...(provisional && { provisional }) })
    }
    // An entity: NIST requires the assembly to carry its own machine-oriented identifier (general.identified-assembly).
    const identity = definition.flags.find((flag) => flag.name === 'uuid' && flag.definition.datatype === 'uuid' && flag.required)
    if (!treatments.length && identity && active.has('general.identified-assembly'))
      treatments.push({ when: 'always', element: 'section', title: { formalName: definition.formalName }, rule: 'general.identified-assembly' })
    fixed.set(definition.id, treatments)
  }
  /** Whether an assembly can print as a section, to a fixed point over containment. */
  const canSection = new Set(assemblies.filter((definition) => fixed.get(definition.id).some((t) => t.element === 'section' || t.element === 'article')).map((d) => d.id))
  for (let changed = true; changed;) {
    changed = false
    for (const definition of assemblies) {
      if (canSection.has(definition.id) || fixed.get(definition.id).some((t) => t.when === 'always')) continue
      if (definition.members.some((member) => member.kind === 'assembly' && canSection.has(member.definition.id))) { canSection.add(definition.id); changed = true }
    }
  }
  /** Whether an assembly always prints as a section: by its own treatment, or because a required member always does. */
  const alwaysSection = new Set(assemblies.filter((d) => fixed.get(d.id).some((t) => t.when === 'always' && (t.element === 'section' || t.element === 'article'))).map((d) => d.id))
  for (let changed = true; changed;) {
    changed = false
    for (const definition of assemblies) {
      if (alwaysSection.has(definition.id) || fixed.get(definition.id).some((t) => t.when === 'always')) continue
      if (definition.members.some((member) => member.min > 0 && member.kind === 'assembly' && alwaysSection.has(member.definition.id))) { alwaysSection.add(definition.id); changed = true }
    }
  }
  const inlineField = (member) => member.kind === 'field' && member.max === 1 && member.definition.datatype !== 'markup-multiline' && !member.definition.flags.length
  const treatmentsOf = new Map()
  for (const definition of assemblies) {
    const treatments = [...fixed.get(definition.id)]
    if (!treatments.some((t) => t.when === 'always') && alwaysSection.has(definition.id))
      treatments.push({ when: 'always', element: 'section', title: { formalName: definition.formalName }, rule: 'general.sectioning-assembly' })
    if (!treatments.some((t) => t.when === 'always')) {
      if (definition.members.some((member) => member.kind === 'assembly' && canSection.has(member.definition.id)))
        treatments.push({ when: 'contains-section', element: 'section', title: { formalName: definition.formalName }, rule: 'general.sectioning-assembly' })
      if (repeated.has(definition.id) && definition.members.every((member) => member.min === 0 || inlineField(member)))
        treatments.push({ when: 'repeated-and-flat', element: 'seglistitem', rule: 'general.flat-records' })
      treatments.push({ when: 'otherwise', element: 'varlistentry', term: { formalName: definition.formalName }, rule: 'general.assembly-entry' })
    }
    treatmentsOf.set(definition.id, treatments)
  }

  /** Index target titles, for references. */
  const targetKind = (index) => {
    const elements = facts.anchors.filter((anchor) => anchor.indexes.includes(index)).flatMap((anchor) => (treatmentsOf.get(anchor.definition.id) ?? []).map((t) => t.element))
    if (!elements.length) return { element: 'link', text: 'authored value', rule: 'general.reference', note: 'NIST declares no unconditional index for this key, so no target is known.' }
    if (elements.every((element) => TITLED.has(element))) return { element: 'xref', text: 'generated', rule: 'general.reference' }
    if (elements.every((element) => UNTITLED.has(element))) return { element: 'link', attribute: 'linkend', text: 'authored value', rule: 'general.reference' }
    return { element: 'xref or link', text: 'generated when the target prints titled, otherwise the authored value', rule: 'general.reference' }
  }
  const referencesOf = (definition, key) => facts.references.filter((reference) => reference.definition === definition &&
    (key.flag ? reference.flag === key.flag : key.field ? reference.field === key.field : reference.value === true))
    .map((reference) => ({ index: reference.index, context: reference.context, ...targetKind(reference.index) }))
  /**
   * A reference by machine-oriented identity (general.uuid-reference): a uuid value, or a uri-reference that is `#`
   * and a uuid. Its target is the object in the document whose own uuid it is, if there is one. It comes after any
   * reference an index constraint declares, and applies when those find no target.
   */
  const identityReference = (datatype) => {
    if (!active.has('general.uuid-reference')) return []
    const fragment = datatype === 'uri-reference'
    if (datatype !== 'uuid' && !fragment) return []
    return [{ identity: 'uuid', ...(fragment && { fragment: '#' }), element: 'xref or link', text: 'generated when the target prints titled, otherwise the authored value',
      missing: 'the authored value, unlinked, reported as unresolved', rule: 'general.uuid-reference' }]
  }

  /** A flag's treatment within its parent. */
  const flagTreatment = (parent, flag) => {
    const datatype = flag.definition.datatype
    const match = matchesFor(parent, { flag: flag.name })[0]
    const declared = referencesOf(parent, { flag: flag.name })
    const own = parent.kind === 'assembly' && flag.name === 'uuid' && datatype === 'uuid'
    // An index constraint is tried first; identity applies when it finds no target, as for a conditional index.
    const references = own ? declared : [...declared, ...identityReference(datatype)]
    if (match?.value) {
      // A value match keeps the flag's entry and changes only the element that prints its value.
      used.add(`${match.id}@${match.definition}`)
      return { as: 'entry', term: { formalName: flag.formalName }, value: { element: match.docbook, ...(match.class && { class: match.class }), rule: match.id }, ...(references.length && { references }), rule: 'general.scalar-entry' }
    }
    if (match) { used.add(`${match.id}@${match.definition}`); return { as: match.attribute ? 'attribute' : 'element', element: match.docbook, ...(match.class && { class: match.class }), ...(!match.attribute && { value: valueOf(datatype) }), rule: match.id } }
    if (parent.kind === 'assembly' && flag.name === 'uuid' && datatype === 'uuid') return { as: 'xml:id', printed: false, rule: 'general.own-uuid' }
    if (facts.anchors.some((anchor) => anchor.definition === parent && anchor.flag === flag.name)) return { as: 'xml:id', printed: false, rule: 'general.indexed-token' }
    const value = valueOf(datatype)
    return { as: 'entry', term: { formalName: flag.formalName }, value, ...(references.length && { references }), rule: references.length ? references[0].rule : 'general.scalar-entry' }
  }
  /** A field member's treatment within its parent. */
  const fieldTreatment = (parent, member) => {
    const field = member.definition
    const match = matchesFor(parent, { member: member.jsonKey })[0] ?? matchesFor(parent, { member: member.name })[0]
    const declared = [...referencesOf(field, { value: true }), ...referencesOf(parent, { field: member.name })]
    const references = [...declared, ...identityReference(field.datatype)]
    const flags = field.flags.map((flag) => ({ name: flag.name, formalName: flag.formalName, datatype: flag.definition.datatype, ...flagTreatment(field, flag) }))
    const base = { ...(flags.length && { flags }), ...(references.length && { references }) }
    if (match) {
      used.add(`${match.id}@${match.definition}`)
      const matched = { element: match.docbook, ...(match.in && { in: match.in }), rule: match.id }
      const value = valueOf(field.datatype)
      if (!match.also) return { as: 'element', ...matched, value, ...base }
      // The also-element holds the value element where DocBook allows it, otherwise the literal text.
      const literal = !value.markup && !allows(match.docbook, value.element) && schema.elements.get(match.docbook)?.text
      const also = { ...matched, value: literal ? { text: 'literal', rule: 'general.also-literal' } : value }
      return { as: 'entry', term: { formalName: member.formalName }, value, also, ...base, rule: 'general.scalar-entry' }
    }
    if (field.datatype === 'markup-multiline' && member.inXml === 'UNWRAPPED') return { as: 'blocks', value: valueOf(field.datatype), ...base, rule: 'general.unwrapped-prose' }
    const none = noMatchFor(parent, member.name)
    if (none) used.add(`no-match@${none.definition ?? ''}#${none.member ?? ''}`)
    return { as: 'entry', term: { formalName: member.formalName }, value: valueOf(field.datatype), ...base, ...(none && { considered: { closest: none.closest, why: none.why, fails: none.fails, layer: none.layer, sssom: none.sssom } }),
      rule: field.datatype === 'markup-multiline' ? 'general.multiline-entry' : references.length ? references[0].rule : 'general.scalar-entry' }
  }

  const definitions = []
  for (const definition of [...facts.definitions].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))) {
    if (definition.kind !== 'assembly') continue
    const treatments = treatmentsOf.get(definition.id)
    const none = noMatchFor(definition)
    if (none) used.add(`no-match@${none.definition ?? ''}#${none.member ?? ''}`)
    const flags = definition.flags.map((flag) => ({ name: flag.name, formalName: flag.formalName, datatype: flag.definition.datatype, description: flag.definition.description, ...flagTreatment(definition, flag) }))
    const members = definition.members.map((member) => ({
      name: member.name, jsonKey: member.jsonKey, kind: member.kind, definition: member.definition.id, formalName: member.formalName,
      description: member.definition.description, min: member.min, max: member.max === Number.POSITIVE_INFINITY ? 'unbounded' : member.max,
      ...(member.kind === 'field' ? { datatype: member.definition.datatype, ...(member.definition.jsonValueKey && { jsonValueKey: member.definition.jsonValueKey }), ...(member.inXml && { inXml: member.inXml }), ...fieldTreatment(definition, member) } : { as: 'assembly' }),
    }))
    definitions.push({
      id: definition.id, name: definition.name, formalName: definition.formalName, description: definition.description, treatments,
      ...(none && { considered: { closest: none.closest, why: none.why, fails: none.fails, layer: none.layer, sssom: none.sssom } }), flags, members,
    })
  }

  // Clashes: placements DocBook's schema does not allow, model order DocBook cannot keep, and choices left to a person.
  const containerOf = (treatment) => treatment.carriedBy ?? (treatment.element === 'varlistentry' ? 'listitem' : treatment.element === 'seglistitem' ? 'seg' : treatment.element)
  const listOf = (element) => ({ varlistentry: 'variablelist', seglistitem: 'segmentedlist' })[element] ?? element
  for (const entry of definitions) {
    const definition = byId.get(entry.id)
    for (const treatment of entry.treatments) {
      if (treatment.label && !carries(treatment.element, 'label')) clash('placement', definition, treatment.label.flag, `${treatment.element} has no label attribute`)
      if (treatment.element === 'seglistitem') continue
      const container = containerOf(treatment)
      let sectionSeen = null
      const later = []
      const place = (part, child, why) => { if (!allows(container, child)) clash('placement', definition, part, `${container} cannot contain ${child}${why ? ` (${why})` : ''}`, { container }) }
      for (const flag of entry.flags) {
        if (flag.as === 'entry') place(`@${flag.name}`, 'variablelist')
        else if (flag.as === 'element') place(`@${flag.name}`, flag.element, flag.rule)
        else if (flag.as === 'attribute' && !treatment.label && !carries(container, flag.element)) clash('placement', definition, `@${flag.name}`, `${container} has no ${flag.element} attribute`)
      }
      for (const member of entry.members) {
        if (member.kind === 'field') {
          if (member.as === 'element') {
            if (member.in) { if (!allows(member.in, member.element)) clash('placement', definition, member.jsonKey, `${member.in} cannot contain ${member.element}`) }
            else place(member.jsonKey, member.element, member.rule)
            if (member.value?.markup === 'blocks') {
              const refused = MARKUP_BLOCKS.filter((block) => !allows(member.element, block))
              if (refused.length) clash('content', definition, member.jsonKey, `${member.element} cannot contain ${refused.join(', ')}, which markup-multiline can render`, { allowed: MARKUP_BLOCKS.filter((block) => allows(member.element, block)) })
            }
          } else if (member.as === 'blocks') for (const block of MARKUP_BLOCKS) place(member.jsonKey, block)
          else place(member.jsonKey, 'variablelist')
          if (member.also && !allows(member.also.in, member.also.element)) clash('placement', definition, member.jsonKey, `${member.also.in} cannot contain ${member.also.element}`)
          if (member.also && member.also.value.element && !member.also.value.markup && !allows(member.also.element, member.also.value.element))
            clash('content', definition, member.jsonKey, `${member.also.element} cannot contain ${member.also.value.element}`, { allowed: [] })
          if (sectionSeen) later.push(member.jsonKey)
          continue
        }
        const target = treatmentsOf.get(member.definition)
        for (const t of target) if (t.carriedBy && t.carriedBy !== container) clash('placement', definition, member.jsonKey, `${member.jsonKey} is carried by a ${t.carriedBy}, but here it is in a ${container}`)
        // An entry is the treatment for an instance none of whose members prints as a section.
        const entryOnly = treatment.when === 'otherwise' && entry.treatments.some((t) => t.when === 'contains-section')
        const elements = [...new Set(target.filter((t) => t.element).map((t) => listOf(t.element)))].filter((element) => !(entryOnly && element === 'section'))
        for (const element of elements) place(member.jsonKey, element)
        if (sectionSeen && elements.some((element) => !AFTER_SECTIONS.has(element))) later.push(member.jsonKey)
        if (elements.includes('section')) sectionSeen ??= member.jsonKey
      }
      if ((treatment.element === 'section' || treatment.element === 'article') && later.length)
        clash('order', definition, null, `NIST's model order puts ${later.join(', ')} after ${sectionSeen}, which can print as a section; DocBook places a section's blocks before its subsections`)
    }
    const nameField = definition.members.find((member) => member.kind === 'field' && (member.name === 'title' || member.name === 'name'))
    const settled = entry.treatments.some((t) => t.when === 'always' && !t.provisional)
    if (nameField && !decidedNameFields.has(definition.id) && !settled && !matchesFor(definition, { member: nameField.jsonKey }).length)
      clash('name-field', definition, nameField.jsonKey, `Has a ${nameField.name} field, not yet decided as a name field: NIST describes it as "${nameField.definition.description ?? ''}"`)
  }
  // Values and inline markup placed in the fixed DocBook containers.
  for (const [container, child] of [['para', 'phrase'], ['para', 'link'], ['para', 'xref'], ['para', 'systemitem'], ['seg', 'phrase'], ['seg', 'link'], ['seg', 'xref'], ['seg', 'systemitem'],
    ['variablelist', 'varlistentry'], ['varlistentry', 'term'], ['varlistentry', 'listitem'], ['listitem', 'para'], ['segmentedlist', 'segtitle'], ['segmentedlist', 'seglistitem'], ['seglistitem', 'seg'],
    ['article', 'info'], ['section', 'title'], ...MARKUP_INLINES.flatMap((inline) => [['title', inline], ['phrase', inline], ['seg', inline], ['para', inline]])])
    if (!allows(container, child)) clashes.push({ id: `placement:docbook:${container}>${child}`, kind: 'placement', definition: null, detail: `${container} cannot contain ${child}` })

  const docbookUsed = new Set(['article', 'info', 'title', 'section', 'variablelist', 'varlistentry', 'term', 'listitem', 'para', 'segmentedlist', 'segtitle', 'seglistitem', 'seg', 'phrase', 'link', 'xref', 'systemitem'])
  for (const entry of definitions) {
    for (const t of entry.treatments) if (t.element) docbookUsed.add(t.element)
    for (const part of [...entry.flags, ...entry.members]) { if (part.element && part.as !== 'attribute') docbookUsed.add(part.element); if (part.also) docbookUsed.add(part.also.element) }
  }
  const docbook = [...docbookUsed].filter((name) => schema.elements.has(name)).sort().map((name) => ({ element: name, documentation: schema.elements.get(name).documentation }))
  clashes.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))

  // Attach each clash, with its provisional treatment, to what it concerns; check provisional treatments against the schema.
  const entryOf = new Map(definitions.map((entry) => [entry.id, entry]))
  for (const found of clashes) {
    const provisional = clashTreatment(found, decisions)
    if (provisional) {
      found.provisional = provisional
      const wrong = provisionalProblem(found, provisional, allows)
      if (wrong) throw new Error(`Provisional treatment for ${found.id}: ${wrong}`)
    }
    if (!found.definition) continue
    const entry = entryOf.get(found.definition)
    const attached = { id: found.id, kind: found.kind, ...(found.container && { container: found.container }), ...(found.allowed && { allowed: found.allowed }), ...(provisional && { provisional }) }
    const part = found.kind === 'placement' || found.kind === 'content'
      ? (found.part.startsWith('@') ? entry.flags.find((flag) => flag.name === found.part.slice(1)) : entry.members.find((member) => member.jsonKey === found.part))
      : entry
    if (!part) throw new Error(`Clash ${found.id} names no part of ${found.definition}`)
    ;(part.clashes ??= []).push(attached)
  }
  return {
    used,
    mapping: {
      release, model, root: facts.root.id, rootKey: facts.root.rootName,
      counts: { assemblies: definitions.length, definitions: facts.definitions.length, clashes: clashes.length },
      rules: rulesApplied(definitions, decisions, schema),
      nameFields: nameFieldEvidence(definitions, decisions, schema),
      definitions,
      anchors: facts.anchors.map((anchor) => ({ definition: anchor.definition.id, flag: anchor.flag, indexes: anchor.indexes })),
      declinedConstraints: facts.declined,
      clashes,
      docbook,
    },
  }
}

/**
 * The treatment a build gives an open clash: a layer's, or for an order clash the fallback's order rule.
 * @returns {object | null} The treatment with its reason and layer, or null.
 */
function clashTreatment(found, decisions) {
  const entry = decisions.clashTreatments.find((t) => t.clash === found.id)
  if (entry) return { ...entry.treatment, why: entry.why, layer: entry.layer }
  const rule = decisions.fallbackClashes.find((r) => r.clash === found.kind)
  return rule ? { ...rule.treatment, why: rule.why, rule: rule.id, layer: 'fallback' } : null
}

/**
 * Check a provisional treatment against the clash it settles for now and the DocBook schema.
 * @param {object} found - The clash.
 * @param {object} provisional - Its treatment, from a layer or the fallback.
 * @param {(parent: string, child: string) => boolean} allows - Whether DocBook allows the child in the parent.
 * @returns {string | null} What is wrong, or null.
 */
function provisionalProblem(found, provisional, allows) {
  if (!provisional.why) return 'gives no reason'
  if (found.kind === 'placement') {
    if (!provisional.element) return 'a placement needs an element'
    if (!allows(found.container, provisional.element)) return `${found.container} cannot contain ${provisional.element}`
    if (provisional.label && !allows(provisional.element, 'phrase')) return `${provisional.element} cannot hold a labelled phrase`
    return null
  }
  if (found.kind === 'order') return provisional.wrap === 'section' && allows('section', 'section') ? null : 'an order clash takes wrap: section'
  if (found.kind === 'name-field') return provisional.nameField === true ? null : 'a name-field clash takes nameField: true'
  return `a ${found.kind} clash takes no provisional treatment`
}

/** Every rule id a treatment, part, value or also-copy names, counted once per treatment or part. */
function ruleUses(definitions) {
  const uses = new Map()
  const add = (ids) => { for (const id of new Set(ids.filter(Boolean))) uses.set(id, (uses.get(id) ?? 0) + 1) }
  const clashRules = (p) => (p.clashes ?? []).map((c) => c.provisional?.rule)
  const partRules = (p) => [p.rule, p.value?.rule, p.also?.rule, p.also?.value?.rule, ...(p.references ?? []).map((r) => r.rule), ...clashRules(p), ...(p.flags ?? []).flatMap(partRules)]
  for (const d of definitions) {
    for (const t of d.treatments) add([t.rule])
    for (const c of clashRules(d)) add([c])
    for (const p of [...d.flags, ...d.members]) add(partRules(p))
  }
  return uses
}

/**
 * The DocBook schema's definition of what a rule produces: an enumerated attribute value, an attribute, or an element.
 * @returns {{of: string, text: string} | null} What is defined, and the schema's text.
 */
function docbookDefinition(rule, schema) {
  const element = rule.carriedBy ?? rule.docbook
  if (rule.class) {
    const owner = rule.docbook
    const text = schema.elements.get(owner)?.values.get('class')?.get(rule.class)
    return text ? { of: `${owner} class="${rule.class}"`, text } : null
  }
  if (element === 'xml:id') return { of: 'xml:id', text: schema.elements.get('section').attributeDocs.get('xml:id') }
  if (rule.attribute) {
    const text = schema.elements.get(rule.section ? 'section' : element)?.attributeDocs.get(rule.docbook)
    return text ? { of: `${rule.section ? 'section' : element} ${rule.docbook}`, text } : null
  }
  const text = schema.elements.get(element)?.documentation
  return text ? { of: element, text } : null
}

/** The rules a mapping applies, in id order, each with its kind, the schema's definition of its DocBook, and its uses. */
function rulesApplied(definitions, decisions, schema) {
  const records = new Map()
  for (const r of [...decisions.general, ...decisions.matches, ...decisions.fallbackClashes]) {
    if (!records.has(r.id)) records.set(r.id, { ...r, for: [] })
    if (r.definition) records.get(r.id).for.push(r.definition)
  }
  const entries = new Map(definitions.map((d) => [d.id, d]))
  /** NIST's description of what a semantic match maps, in this model. */
  const nist = (match) => {
    const entry = entries.get(match.definition)
    if (!entry) return null
    const part = match.member ? entry.members.find((m) => m.jsonKey === match.member || m.name === match.member)
      : match.flag ? entry.flags.find((f) => f.name === match.flag) : entry
    return { definition: match.definition, ...(match.member && { member: match.member }), ...(match.flag && { flag: match.flag }), text: part.description }
  }
  return [...ruleUses(definitions)].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([id, uses]) => {
    const r = records.get(id)
    if (!r) throw new Error(`Treatment names unrecorded rule ${id}`)
    const evidence = r.kind !== 'semantic' ? null
      : r.datatypes ? r.datatypes.map((datatype) => ({ datatype }))
        : decisions.matches.filter((m) => m.id === id).map(nist).filter(Boolean)
    return {
      id, layer: r.layer, kind: r.kind, applies: r.applies ?? null, docbook: r.carriedBy ? null : r.docbook ?? null, ...(r.carriedBy && { carriedBy: r.carriedBy }),
      ...(r.class && { class: r.class }), definition: docbookDefinition(r, schema), ...(evidence && { nist: evidence }), ...(r.for.length && { for: r.for }),
      uses, register: r.register, why: r.why, ...(r.sssom && { sssom: sssomRecord(r) }),
    }
  })
}

/** An entry's SSSOM record: its recorded fields, with the rule it applies as its curation rule. */
function sssomRecord(entry) {
  return { ...entry.sssom, ...(entry.id && { curation_rule: entry.id }), ...(entry.why && { curation_rule_text: entry.why }) }
}

/** The name fields a mapping applies, decided and provisional, each with its layer and NIST's description of the field. */
export function nameFieldEvidence(definitions, decisions, schema) {
  const entries = new Map(definitions.map((d) => [d.id, d]))
  const fields = [...decisions.nameFields.map((n) => ({ ...n, status: 'decided' }))]
  for (const entry of decisions.clashTreatments) {
    const found = /^name-field:(.+)#(.+)$/u.exec(entry.clash)
    if (found && entry.treatment.nameField) fields.push({ definition: found[1], field: found[2], kind: 'semantic', status: 'provisional', layer: entry.layer, sssom: entry.sssom })
  }
  return fields.filter((n) => entries.has(n.definition)).map((n) => ({
    definition: n.definition, field: n.field, layer: n.layer, kind: n.kind, status: n.status, ...(n.sssom && { sssom: sssomRecord({ ...n, why: n.why }) }),
    nist: entries.get(n.definition).members.find((m) => m.name === n.field)?.description ?? null,
    docbook: { of: 'title', text: schema.elements.get('title').documentation },
  }))
}

/**
 * Check the recorded decisions against their own vocabulary, the DocBook schema and one model's OSCAL facts.
 * A semantic rule must have both texts the claim rests on: NIST's description of what it maps, and the DocBook
 * schema's definition of what it produces. Datatypes a semantic general rule names must be ones the facts know.
 * @param {object} decisions - The recorded decisions.
 * @param {{elements: Map}} schema - DocBook schema facts.
 * @param {object} facts - One model's facts.
 * @param {readonly string[]} datatypes - Datatypes the facts reader accepts.
 * @returns {string[]} Problems; empty when the decisions are consistent.
 */
export function checkDecisions(decisions, schema, facts, datatypes) {
  const problems = []
  const kinds = new Set(decisions.kinds.map((k) => k.id))
  const questions = new Set(decisions.questions.map((q) => q.id))
  if (!decisions.principle?.text) problems.push('decisions.json records no principle')
  const byId = new Map(facts.definitions.map((d) => [d.id, d]))
  for (const r of [...decisions.general, ...decisions.matches]) {
    if (!kinds.has(r.kind)) { problems.push(`Rule ${r.id} has unknown kind ${r.kind}`); continue }
    if (!r.why) problems.push(`Rule ${r.id} gives no reason`)
    if (r.kind !== 'semantic') continue
    if (!r.carriedBy && !docbookDefinition(r, schema)) problems.push(`Semantic rule ${r.id}: the DocBook schema does not define ${r.docbook}${r.class ? ` class="${r.class}"` : ''}`)
    if (!r.definition) {
      if (!r.datatypes?.length) problems.push(`Semantic general rule ${r.id} names no datatypes`)
      for (const t of r.datatypes ?? []) if (!datatypes.includes(t)) problems.push(`Semantic rule ${r.id} names unknown datatype ${t}`)
      continue
    }
    const definition = byId.get(r.definition)
    if (!definition) continue // another model's definition
    const target = r.member ? definition.members?.find((m) => m.jsonKey === r.member || m.name === r.member)?.definition
      : r.flag ? definition.flags?.find((f) => f.name === r.flag)?.definition : definition
    if (!target) problems.push(`Semantic rule ${r.id}: ${r.definition} has no ${r.member ?? `@${r.flag}`}`)
    else if (!target.description) problems.push(`Semantic rule ${r.id}: NIST gives no description of ${r.definition}${r.member ? `#${r.member}` : r.flag ? `#@${r.flag}` : ''}`)
  }
  for (const n of decisions.nameFields) {
    if (!kinds.has(n.kind)) problems.push(`Name field for ${n.definition} has unknown kind ${n.kind}`)
    const field = byId.get(n.definition)?.members?.find((m) => m.name === n.field)
    if (byId.has(n.definition) && !field?.definition.description) problems.push(`Name field ${n.definition}#${n.field}: NIST gives no description`)
  }
  for (const n of decisions.noMatch) {
    if (!n.fails?.length) problems.push(`No-match record ${n.definition ?? ''}#${n.member ?? ''} names no failed question`)
    for (const q of n.fails ?? []) if (!questions.has(q)) problems.push(`No-match record ${n.definition ?? ''}#${n.member ?? ''} names unknown question ${q}`)
  }
  return problems
}
