/**
 * @file Reads the OSCAL facts the mapping needs from oscal-metaschema-typescript model metadata.
 *
 * Ported from oscal-docbook's `src/structure.mjs` (commit 4bf5746), which projects the same metadata. Additions: each
 * definition's NIST description text, the `in-xml` setting of each field use, and `//` at any step of an index target.
 * The metadata stays authoritative; this only reads it. A construct that would change the JSON shape, and that this
 * reader does not interpret, is refused rather than ignored.
 */

/** Canonical Metaschema datatypes this reader accepts. */
export const SUPPORTED_DATATYPES = Object.freeze([
  'base64', 'boolean', 'date', 'date-time', 'date-time-with-timezone', 'email-address', 'integer', 'ip-v4-address',
  'ip-v6-address', 'markup-line', 'markup-multiline', 'non-negative-integer', 'positive-integer', 'string', 'token',
  'uri', 'uri-reference', 'uuid',
])

/**
 * Deprecated datatype names and their canonical spellings, from NIST's `datatype-normalize` table.
 * @see https://github.com/usnistgov/metaschema-xslt/blob/04a4a4cd276c765a9c0bfd0e9a55ed0980e0adef/src/common/datatypes.xsl#L12-L33
 */
const DATATYPE_ALIASES = new Map([
  ['base64Binary', 'base64'],
  ['dateTime', 'date-time'],
  ['dateTime-with-timezone', 'date-time-with-timezone'],
  ['email', 'email-address'],
  ['nonNegativeInteger', 'non-negative-integer'],
  ['positiveInteger', 'positive-integer'],
])

/** A construct in the metadata that this reader does not interpret. */
export class FactsError extends Error {
  /** @param {string} message - Explanation. @param {string} context - Readable definition id or model. */
  constructor(message, context) {
    super(`${message} (${context})`)
    this.name = 'FactsError'
  }
}

/**
 * Parse a restricted Metapath target into steps, or return null for syntax this reader does not interpret.
 * Supported: `.`; `/`-separated name steps, each optionally reached by `//` (descendant); `(a|b)` unions; a leading
 * `.`, `./` or `.//`; and trailing predicates, which are reported so that callers decline conditional constraints.
 * @param {string} target - Metapath expression.
 * @returns {{steps: {names: string[], descendant: boolean, predicate: boolean}[]} | null} Parsed path.
 */
export function parseTargetPath(target) {
  let rest = target.trim()
  if (rest === '.') return { steps: [] }
  if (rest.startsWith('.[')) return { steps: [{ names: ['.'], descendant: false, predicate: true }] }
  if (rest.startsWith('./') && !rest.startsWith('.//')) rest = rest.slice(2)
  else if (rest.startsWith('.//')) rest = rest.slice(1)
  const name = '[A-Za-z_][A-Za-z0-9_.-]*'
  const step = new RegExp(`^(//)?(?:(${name})|\\((${name}(?:\\|${name})*)\\))(\\[[^\\]]*\\])?(?=/|$)`, 'u')
  const steps = []
  while (rest) {
    if (steps.length && rest.startsWith('/') && !rest.startsWith('//')) rest = rest.slice(1)
    const match = step.exec(rest)
    if (!match) return null
    steps.push({ names: match[2] ? [match[2]] : match[3].split('|'), descendant: Boolean(match[1]), predicate: Boolean(match[4]) })
    rest = rest.slice(match[0].length)
  }
  return steps.length ? { steps } : null
}

/**
 * Read one model's facts: every definition reachable from its root, with members, flags, datatypes, formal names,
 * descriptions, `in-xml`, the anchors and references that unconditional `index` and `index-has-key` constraints declare,
 * and NIST's `allowed-values` constraints with each value's description.
 * @param {{tag: string, model: string, rootDefinitionIds: string[], graph: object}} metadata - One model's metadata.
 * @returns {{tag: string, model: string, root: object, definitions: object[], anchors: object[], references: object[], declined: object[], allowedValues: object[]}} Facts.
 */
export function readFacts(metadata) {
  const { graph } = metadata
  const records = new Map()
  for (const item of [...graph.definitions, ...graph.occurrences, ...graph.modelGroups, ...graph.constraints]) records.set(item.id, item)
  const nodes = new Map(graph.nodes.map((node) => [node.id, node]))
  const modules = new Map(graph.modules.map((module) => [module.id, module]))
  const record = (id) => {
    const found = records.get(id)
    if (!found) throw new FactsError(`Dangling metadata reference ${id}`, metadata.model)
    return found
  }
  const attribute = (item, name) => item.attributes?.[name]?.value
  const mapping = (item, kind) => item.mappings?.find((entry) => entry.kind === kind)
  const text = (id) => {
    const node = nodes.get(id)
    if (!node) return ''
    if (node.kind === 'text') return node.value
    return (node.children ?? []).map(text).join('')
  }
  const clean = (value) => value.replace(/\s+/gu, ' ').trim()
  const formalName = (item) => {
    const id = item.documentation?.formalNames?.[0]
    return id ? clean(text(id)) || null : null
  }
  const description = (item) => {
    const ids = item.documentation?.descriptions ?? []
    return ids.length ? clean(ids.map(text).join(' ')) || null : null
  }

  const readable = new Map()
  const readableId = (definition) => {
    if (readable.has(definition.id)) return readable.get(definition.id)
    const local = `${definition.kind}:${definition.name}`
    const id = definition.ownerDefinitionId
      ? `${readableId(record(definition.ownerDefinitionId))}/${local}`
      : `${modules.get(definition.moduleId).shortName.value}:${local}`
    readable.set(definition.id, id)
    return id
  }
  const rejectUnsupported = (item, context) => {
    for (const kind of ['json-key', 'json-value-key-flag']) if (mapping(item, kind)) throw new FactsError(`Unsupported ${kind}`, context)
    if (attribute(item, 'collapsible') === 'yes') throw new FactsError('Unsupported collapsible field', context)
  }

  const compiled = new Map()
  const definitions = []
  const read = (definition) => {
    if (compiled.has(definition.id)) return compiled.get(definition.id)
    const id = readableId(definition)
    rejectUnsupported(definition, id)
    const fact = {
      id,
      kind: definition.kind,
      name: definition.name,
      formalName: formalName(definition) ?? definition.name,
      description: description(definition),
      useName: mapping(definition, 'use-name')?.value.trim() || definition.name,
    }
    compiled.set(definition.id, fact)
    definitions.push(fact)
    if (definition.kind !== 'assembly') {
      const datatype = definition.datatype?.value ?? 'string'
      fact.datatype = DATATYPE_ALIASES.get(datatype) ?? datatype
      if (!SUPPORTED_DATATYPES.includes(fact.datatype)) throw new FactsError(`Unsupported datatype ${fact.datatype}`, id)
    }
    if (definition.kind === 'flag') { fact.constraintIds = definition.constraintIds; return fact }
    fact.flags = definition.flagIds.map((flagId) => {
      const occurrence = record(flagId)
      rejectUnsupported(occurrence, id)
      const flag = read(record(occurrence.definitionId))
      return {
        name: mapping(occurrence, 'use-name')?.value.trim() || flag.useName,
        required: attribute(occurrence, 'required') === 'yes',
        formalName: formalName(occurrence) ?? flag.formalName,
        definition: flag,
      }
    })
    if (new Set(fact.flags.map((flag) => flag.name)).size !== fact.flags.length) throw new FactsError('Duplicate flag name', id)
    if (definition.kind === 'field') {
      fact.jsonValueKey = mapping(definition, 'json-value-key')?.value.trim() || null
      if (fact.flags.length && !fact.jsonValueKey) throw new FactsError('Field with flags lacks an explicit json-value-key', id)
      fact.inXml = attribute(definition, 'in-xml') ?? null
      fact.constraintIds = definition.constraintIds
      return fact
    }
    fact.rootName = mapping(definition, 'root-name')?.value.trim() || null
    fact.members = []
    let choices = 0
    const members = (children, choice) => {
      for (const childId of children) {
        const item = record(childId)
        if (childId.startsWith('group:')) {
          if (item.kind !== 'choice' || choice !== null) throw new FactsError(`Unsupported model group ${item.kind}`, id)
          choices += 1
          members(item.children, choices)
          continue
        }
        if (item.kind !== 'assembly' && item.kind !== 'field') throw new FactsError(`Unsupported model member ${item.kind}`, id)
        rejectUnsupported(item, id)
        const target = read(record(item.definitionId))
        const useName = mapping(item, 'use-name')?.value.trim() || target.useName
        const min = Number(item.cardinality.min?.value ?? '0')
        const maxValue = item.cardinality.max?.value ?? '1'
        const max = maxValue === 'unbounded' ? Number.POSITIVE_INFINITY : Number(maxValue)
        const groupAs = mapping(item, 'group-as')
        let jsonKey = useName
        if (max > 1) {
          if (!groupAs) throw new FactsError(`Repeated ${useName} lacks group-as`, id)
          if (groupAs.attributes['in-json']?.value !== 'ARRAY') throw new FactsError(`Unsupported in-json for ${useName}`, id)
          jsonKey = groupAs.attributes.name.value
        }
        fact.members.push({
          kind: target.kind,
          name: useName,
          jsonKey,
          min,
          max,
          choice,
          inXml: attribute(item, 'in-xml') ?? target.inXml ?? null,
          formalName: formalName(item) ?? target.formalName,
          definition: target,
        })
      }
    }
    if (definition.modelGroupId) {
      const group = record(definition.modelGroupId)
      if (group.kind !== 'model') throw new FactsError(`Unexpected model root ${group.kind}`, id)
      members(group.children, null)
    }
    const keys = [...fact.flags.map((flag) => flag.name), ...fact.members.map((member) => member.jsonKey)]
    if (new Set(keys).size !== keys.length) throw new FactsError('Duplicate JSON member name', id)
    fact.constraintIds = definition.constraintIds
    return fact
  }

  if (metadata.rootDefinitionIds.length !== 1) throw new FactsError('Exactly one root definition is required', metadata.model)
  const root = read(record(metadata.rootDefinitionIds[0]))
  if (root.kind !== 'assembly' || !root.rootName) throw new FactsError('Root definition must be an assembly with a root name', root.id)
  const { anchors, references, declined } = readIndexes(definitions, record)
  const allowedValues = readAllowedValues(definitions, record, clean)
  for (const definition of definitions) delete definition.constraintIds
  return { tag: metadata.tag, model: metadata.model, root, definitions, anchors, references, declined, allowedValues }
}

/** Split a Metapath expression on top-level `|`, outside brackets and parentheses. */
function splitUnion(target) {
  const parts = []
  let depth = 0
  let start = 0
  for (let at = 0; at < target.length; at += 1) {
    const character = target[at]
    if (character === '[' || character === '(') depth += 1
    else if (character === ']' || character === ')') depth -= 1
    else if (character === '|' && depth === 0) { parts.push(target.slice(start, at)); start = at + 1 }
  }
  parts.push(target.slice(start))
  return parts.map((part) => part.trim())
}

/** Definitions a parsed, predicate-free path selects from a context definition. */
function select(context, path) {
  let current = [context]
  for (const step of path.steps) {
    const next = []
    const add = (definition) => { if (!next.includes(definition)) next.push(definition) }
    for (const definition of current) {
      if (step.descendant) {
        const seen = new Set()
        const queue = [definition]
        while (queue.length) {
          for (const member of queue.shift().members ?? []) {
            if (step.names.includes(member.name)) add(member.definition)
            if (!seen.has(member.definition)) { seen.add(member.definition); queue.push(member.definition) }
          }
        }
      } else for (const member of definition.members ?? []) if (step.names.includes(member.name)) add(member.definition)
    }
    current = next
  }
  return current
}

/**
 * Read unconditional `index` and `index-has-key` constraints with one unpatterned key field. Index keys become
 * anchors; index-has-key keys become references. Nested, predicated, patterned or multi-key constraints are declined
 * and listed, not evaluated.
 */
function readIndexes(definitions, record) {
  const anchors = []
  const references = []
  const declined = []
  for (const definition of definitions) {
    for (const constraintId of definition.constraintIds ?? []) {
      const constraint = record(constraintId)
      if (constraint.kind !== 'index' && constraint.kind !== 'index-has-key') continue
      const index = constraint.attributes.name?.value
      const target = constraint.expressions.find((expression) => expression.name === 'target')?.fact.value
      const keys = constraint.members.filter((member) => member.kind === 'key-field')
      const paths = target === undefined ? [null] : splitUnion(target).map(parseTargetPath)
      const reason = constraint.parentConstraintId ? 'nested in another constraint'
        : paths.some((path) => !path) ? (target?.includes('[') ? 'conditional target' : 'target syntax not interpreted')
          : paths.some((path) => path.steps.some((step) => step.predicate)) ? 'conditional target'
            : keys.length !== 1 ? 'more than one key field'
              : keys[0].attributes.pattern ? 'patterned key' : null
      const keyTarget = keys[0]?.attributes.target.value.trim()
      const key = reason ? null
        : keyTarget === '.' ? { value: true }
          : /^@[A-Za-z_][A-Za-z0-9_.-]*$/u.test(keyTarget) ? { flag: keyTarget.slice(1) }
            : /^[A-Za-z_][A-Za-z0-9_.-]*$/u.test(keyTarget) ? { field: keyTarget } : null
      if (!key) {
        declined.push({ kind: constraint.kind, index, context: definition.id, target: target ?? null, key: keyTarget ?? null, reason: reason ?? 'key syntax not interpreted' })
        continue
      }
      const selected = []
      for (const path of paths) for (const item of path.steps.length ? select(definition, path) : [definition]) if (!selected.includes(item)) selected.push(item)
      if (!selected.length) throw new FactsError(`Constraint target ${target} selects no definition`, definition.id)
      for (const item of selected) {
        if (constraint.kind === 'index') {
          if (!key.flag || !item.flags?.some((flag) => flag.name === key.flag)) throw new FactsError(`Index key ${keyTarget} is not a flag of ${item.id}`, definition.id)
          const existing = anchors.find((anchor) => anchor.definition === item)
          if (existing && existing.flag !== key.flag) throw new FactsError(`Conflicting anchor flags for ${item.id}`, definition.id)
          if (!existing) anchors.push({ definition: item, flag: key.flag, indexes: [index] })
          else if (!existing.indexes.includes(index)) existing.indexes.push(index)
        } else if (!references.some((r) => r.definition === item && r.index === index && r.flag === key.flag && r.field === key.field && r.value === key.value)) {
          references.push({ definition: item, ...key, index, context: definition.id })
        }
      }
    }
  }
  return { anchors, references, declined }
}

/** Positions of top-level occurrences of a character class, outside brackets, parentheses and quoted strings. */
function scan(text, visit) {
  let depth = 0
  let quote = null
  for (let at = 0; at < text.length; at += 1) {
    const character = text[at]
    if (quote) { if (character === quote) quote = null; continue }
    if (character === "'" || character === '"') { quote = character; continue }
    if (visit(character, at, depth) === false) return
    if (character === '[' || character === '(') depth += 1
    else if (character === ']' || character === ')') depth -= 1
  }
}

/**
 * Expand a Metapath target into paths without step-level groups: `a|b` becomes two paths, and `(x|y)/z` becomes `x/z`
 * and `y/z`. Predicates are kept as written.
 * @param {string} target - Metapath expression.
 * @returns {string[]} Paths.
 */
export function expandTarget(target) {
  const branches = []
  let start = 0
  scan(target, (character, at, depth) => { if (character === '|' && depth === 0) { branches.push(target.slice(start, at)); start = at + 1 } })
  branches.push(target.slice(start))
  if (branches.length > 1) return branches.flatMap((branch) => expandTarget(branch.trim()))
  // The first group that is a step (not inside a predicate) expands into its alternatives.
  let open = -1
  let close = -1
  let inPredicate = 0
  scan(target, (character, at, depth) => {
    if (character === '[') inPredicate += 1
    else if (character === ']') inPredicate -= 1
    else if (character === '(' && inPredicate === 0 && open < 0) open = at
    else if (character === ')' && inPredicate === 0 && open >= 0 && depth === 1) { close = at; return false }
    return undefined
  })
  if (open < 0) return [target.trim()]
  const inner = target.slice(open + 1, close)
  return expandTarget(inner).flatMap((alternative) => expandTarget(`${target.slice(0, open)}${alternative}${target.slice(close + 1)}`))
}

/**
 * Parse an expanded path into steps, each with the predicates written on it, or null for syntax this reader does not
 * interpret. A step is `.`, a name, or a final `@flag`; `//` before a step makes it a descendant step.
 * @param {string} path - One path from expandTarget.
 * @returns {{descendant: boolean, name: string, predicates: string[]}[] | null} Steps.
 */
export function parseSteps(path) {
  const pieces = []
  let start = 0
  let descendant = false
  let rest = path.trim()
  if (rest.startsWith('//')) { descendant = true; rest = rest.slice(2) }
  const flush = (end) => { pieces.push({ descendant, text: rest.slice(start, end).trim() }) }
  scan(rest, (character, at, depth) => {
    if (character !== '/' || depth !== 0) return undefined
    if (at < start || at === 0) return undefined
    flush(at)
    descendant = rest[at + 1] === '/'
    start = at + (descendant ? 2 : 1)
    return undefined
  })
  flush(rest.length)
  const steps = []
  for (const piece of pieces) {
    const match = /^(\.|@?[A-Za-z_][A-Za-z0-9_.-]*)((?:\[.*\])*)$/u.exec(piece.text)
    if (!match) return null
    const predicates = []
    let from = -1
    scan(match[2], (character, index, depth) => {
      if (character === '[' && depth === 0) from = index + 1
      else if (character === ']' && depth === 1) predicates.push(match[2].slice(from, index).trim())
      return undefined
    })
    if (match[1].startsWith('@') && piece !== pieces.at(-1)) return null
    steps.push({ descendant: piece.descendant, name: match[1], predicates })
  }
  return steps
}

/**
 * Read NIST's `allowed-values` constraints on the given definitions. Each target is expanded into paths whose steps are
 * resolved to definitions by name; predicates are recorded as written, not evaluated, so a value list may apply only
 * to some instances of what it selects. A constraint whose target cannot be resolved is kept with a reason.
 * @param {object[]} definitions - Facts, each still carrying `constraintIds`.
 * @param {(id: string) => object} record - Metadata record by id.
 * @param {(value: string) => string} clean - Whitespace normaliser.
 * @returns {object[]} Allowed-values facts, in definition order.
 */
function readAllowedValues(definitions, record, clean) {
  const found = []
  for (const definition of definitions) {
    for (const constraintId of definition.constraintIds ?? []) {
      const constraint = record(constraintId)
      if (constraint.kind !== 'allowed-values') continue
      const target = constraint.attributes.target?.value?.trim() ?? '.'
      const paths = []
      let reason = constraint.parentConstraintId ? 'nested in another constraint' : null
      for (const path of reason ? [] : expandTarget(target)) {
        const steps = parseSteps(path)
        if (!steps) { reason = 'target syntax not interpreted'; break }
        let current = [definition]
        const conditions = []
        let flag = null
        for (const step of steps) {
          for (const predicate of step.predicates) conditions.push({ step: step.name, predicate })
          if (step.name === '.') { if (step.descendant) { reason = 'target syntax not interpreted'; break } continue }
          if (step.name.startsWith('@')) { flag = step.name.slice(1); continue }
          current = current.flatMap((item) => select(item, { steps: [{ names: [step.name], descendant: step.descendant }] }))
          current = [...new Set(current)]
        }
        if (reason) break
        const selects = current
          .filter((item) => (flag ? item.flags?.some((entry) => entry.name === flag) : true))
          .map((item) => ({ definition: item.id, ...(flag && { flag }) }))
        paths.push({ path, selects, conditions })
      }
      const values = constraint.members.filter((member) => member.kind === 'enum').map((member) => ({
        value: member.attributes.value.value,
        description: clean(member.text ?? ''),
        ...(member.attributes.deprecated && { deprecated: member.attributes.deprecated.value }),
      }))
      found.push({
        id: constraint.attributes.id?.value ?? null,
        context: definition.id,
        target,
        allowOther: constraint.attributes['allow-other']?.value === 'yes',
        extensible: constraint.attributes.extensible?.value ?? null,
        ...(reason ? { reason } : { paths }),
        values,
      })
    }
  }
  return found
}
