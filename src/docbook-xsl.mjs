/**
 * @file Reads DocBook XSL's FO title-page specification: for each element with a title page, the info elements the
 * stylesheets print on it. This is what ordinary DocBook processing shows of an element's info; an info element not
 * listed is not printed on that title page. It describes the reference stylesheets, and decides nothing.
 */
import { XMLParser } from 'fast-xml-parser'

const parser = new XMLParser({ preserveOrder: true, ignoreAttributes: false, attributeNamePrefix: '', processEntities: false, trimValues: true })
const tagOf = (node) => Object.keys(node).find((key) => key !== ':@' && key !== '#text' && key !== '#comment')

/**
 * Read a titlepage.templates.xml.
 * @param {string} text - The specification's XML text.
 * @returns {Map<string, {recto: string[], verso: string[]}>} Printed info elements by element, in the order printed.
 */
export function readTitlePages(text) {
  const pages = new Map()
  const visit = (nodes) => {
    for (const node of nodes) {
      const tag = tagOf(node)
      if (!tag) continue
      if (tag === 't:titlepage') {
        const element = node[':@']['t:element']
        const sides = { recto: [], verso: [] }
        for (const child of node[tag]) {
          if (tagOf(child) !== 't:titlepage-content') continue
          const side = child[':@']['t:side']
          for (const item of child['t:titlepage-content']) {
            const name = tagOf(item)
            if (name && !name.startsWith('t:') && !sides[side].includes(name)) sides[side].push(name)
          }
        }
        if (!pages.has(element)) pages.set(element, sides)
        continue
      }
      if (Array.isArray(node[tag])) visit(node[tag])
    }
  }
  visit(parser.parse(text))
  return pages
}
