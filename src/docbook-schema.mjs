/**
 * @file Reads the DocBook 5.0 RELAX NG schema: each element's documentation, the child elements it may contain and
 * the attributes it may carry. "May contain" ignores order and counts: it answers whether DocBook allows an element
 * inside another at all, which is what the mapping check needs. Enumerated attribute values are read with the
 * schema's definition of each, and a named pattern (a DocBook class such as db.components) can be resolved to the
 * elements it allows.
 */
import { XMLParser } from 'fast-xml-parser'

const parser = new XMLParser({ preserveOrder: true, ignoreAttributes: false, attributeNamePrefix: '', trimValues: true })

/** The tag of a preserveOrder node, ignoring the attribute and text entries. */
const tagOf = (node) => Object.keys(node).find((key) => key !== ':@' && key !== '#text')
const local = (tag) => tag?.replace(/^.*:/u, '')

/**
 * Read a DocBook RELAX NG schema.
 * @param {string} text - The schema's XML text.
 * @returns {{elements: Map<string, {documentation: string|null, children: Set<string>, attributes: Set<string>, text: boolean,
 *   values: Map<string, Map<string, string|null>>, attributeDocs: Map<string, string>}>, resolve: (pattern: string) => string[]}} Facts by element name, and a
 *   resolver from a named pattern to the elements it allows at its top level.
 */
export function readDocBookSchema(text) {
  const tree = parser.parse(text)
  const grammar = tree.find((node) => local(tagOf(node)) === 'grammar')
  const defines = new Map()
  const elementPatterns = []

  /** Collect defines and element patterns anywhere in the tree. */
  const visit = (nodes) => {
    for (const node of nodes) {
      const tag = local(tagOf(node))
      if (!tag) continue
      if (tag === 'define') {
        const name = node[':@'].name
        if (!defines.has(name)) defines.set(name, [])
        defines.get(name).push(node[tagOf(node)])
      }
      if (tag === 'element' && node[':@']?.name) elementPatterns.push(node)
      if (Array.isArray(node[tagOf(node)])) visit(node[tagOf(node)])
    }
  }
  visit(grammar[tagOf(grammar)])

  const textOf = (nodes) => nodes.map((node) => node['#text'] ?? (Array.isArray(node[tagOf(node)]) ? textOf(node[tagOf(node)]) : '')).join('')

  /**
   * Walk a content pattern: record child element names, attribute names and whether text is allowed, following refs but
   * not entering child elements or attributes.
   */
  const walk = (nodes, entry, seen) => {
    const { children, attributes } = entry
    for (const node of nodes) {
      const tag = local(tagOf(node))
      if (!tag || tag === 'documentation') continue
      const content = node[tagOf(node)]
      if (tag === 'element') { if (node[':@']?.name) children.add(local(node[':@'].name)); continue }
      if (tag === 'attribute') {
        const name = node[':@']?.name
        if (name) {
          attributes.add(name)
          const doc = (content ?? []).find((child) => local(tagOf(child)) === 'documentation')
          if (doc && !entry.attributeDocs.has(name)) entry.attributeDocs.set(name, textOf(doc[tagOf(doc)]).replace(/\s+/gu, ' ').trim())
          const values = new Map()
          enumerate(content ?? [], values, new Set())
          if (values.size) {
            if (!entry.values.has(name)) entry.values.set(name, new Map())
            for (const [value, documentation] of values) if (!entry.values.get(name).has(value)) entry.values.get(name).set(value, documentation)
          }
        }
        continue
      }
      if (tag === 'text' || tag === 'data' || tag === 'value') { entry.text = true; continue }
      if (tag === 'ref' || tag === 'parentRef') {
        const name = node[':@'].name
        if (seen.has(name)) continue
        seen.add(name)
        for (const body of defines.get(name) ?? []) walk(body, entry, seen)
        continue
      }
      if (Array.isArray(content)) walk(content, entry, seen)
    }
  }

  /** Collect enumerated values, each with the documentation that follows it, following refs. */
  const enumerate = (nodes, values, seen) => {
    nodes.forEach((node, at) => {
      const tag = local(tagOf(node))
      if (tag === 'value') {
        const next = nodes[at + 1]
        const doc = next && local(tagOf(next)) === 'documentation' ? textOf(next[tagOf(next)]).replace(/\s+/gu, ' ').trim() : null
        values.set(textOf(node[tagOf(node)]).trim(), doc)
      } else if (tag === 'ref') {
        const name = node[':@'].name
        if (seen.has(name)) return
        seen.add(name)
        for (const body of defines.get(name) ?? []) enumerate(body, values, seen)
      } else if (tag && tag !== 'documentation' && Array.isArray(node[tagOf(node)])) enumerate(node[tagOf(node)], values, seen)
    })
  }

  /** Elements a named pattern allows at its top level, following refs but not entering elements. */
  const resolve = (pattern) => {
    if (!defines.has(pattern)) throw new Error(`DocBook schema has no pattern ${pattern}`)
    const found = new Set()
    const seen = new Set([pattern])
    const collect = (nodes) => {
      for (const node of nodes) {
        const tag = local(tagOf(node))
        if (!tag || tag === 'documentation' || tag === 'attribute') continue
        if (tag === 'element') { if (node[':@']?.name) found.add(local(node[':@'].name)); continue }
        if (tag === 'ref') {
          const name = node[':@'].name
          if (!seen.has(name)) { seen.add(name); for (const body of defines.get(name) ?? []) collect(body) }
          continue
        }
        if (Array.isArray(node[tagOf(node)])) collect(node[tagOf(node)])
      }
    }
    for (const body of defines.get(pattern)) collect(body)
    return [...found].sort()
  }

  const elements = new Map()
  for (const node of elementPatterns) {
    const name = local(node[':@'].name)
    const body = node[tagOf(node)]
    const doc = body.find((child) => local(tagOf(child)) === 'documentation')
    if (!elements.has(name)) elements.set(name, { documentation: null, children: new Set(), attributes: new Set(), text: false, values: new Map(), attributeDocs: new Map() })
    const entry = elements.get(name)
    if (doc && !entry.documentation) entry.documentation = textOf(doc[tagOf(doc)]).replace(/\s+/gu, ' ').trim()
    walk(body, entry, new Set())
  }
  return { elements, resolve }
}
