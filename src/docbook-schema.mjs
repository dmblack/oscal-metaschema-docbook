/**
 * @file Reads the DocBook 5.0 RELAX NG schema: each element's documentation, the child elements it may contain and
 * the attributes it may carry. "May contain" ignores order and counts: it answers whether DocBook allows an element
 * inside another at all, which is what the mapping check needs.
 */
import { XMLParser } from 'fast-xml-parser'

const parser = new XMLParser({ preserveOrder: true, ignoreAttributes: false, attributeNamePrefix: '', trimValues: true })

/** The tag of a preserveOrder node, ignoring the attribute and text entries. */
const tagOf = (node) => Object.keys(node).find((key) => key !== ':@' && key !== '#text')
const local = (tag) => tag?.replace(/^.*:/u, '')

/**
 * Read a DocBook RELAX NG schema.
 * @param {string} text - The schema's XML text.
 * @returns {{elements: Map<string, {documentation: string|null, children: Set<string>, attributes: Set<string>, text: boolean}>}} Facts by element name.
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
      if (tag === 'attribute') { if (node[':@']?.name) attributes.add(node[':@'].name); continue }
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

  const elements = new Map()
  for (const node of elementPatterns) {
    const name = local(node[':@'].name)
    const body = node[tagOf(node)]
    const doc = body.find((child) => local(tagOf(child)) === 'documentation')
    if (!elements.has(name)) elements.set(name, { documentation: null, children: new Set(), attributes: new Set(), text: false })
    const entry = elements.get(name)
    if (doc && !entry.documentation) entry.documentation = textOf(doc[tagOf(doc)]).replace(/\s+/gu, ' ').trim()
    walk(body, entry, new Set())
  }
  return { elements }
}
