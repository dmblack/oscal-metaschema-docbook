# Consumption review: the SSP render against published SSP structures

Written 2026-12-28. This review asks what a reader of a published System
Security Plan needs. It compares the current render of NIST's SSP example
with two published SSP structures, one from NIST and one from ASD. It records
what can be changed without opinion and what needs a decision.

The smaller fixes found earlier are kept in the [backlog](#backlog-held-not-dropped)
below. They are held back, not dropped.

## What was rendered

| Input | Version |
|---|---|
| SSP | `examples/ssp/json/ssp-example.json` from usnistgov/oscal-content v1.6.0, with the remarks of back-matter resource 1 deleted. These remarks hit the open clash `placement:…resource#remarks`, which refuses the unmodified file. |
| Mapping | this repository at 757af26 (OSCAL 1.2.3) |
| Converter | oscal-docbook at b474087 |
| Publisher | Sheetfed, DocBook XSL and FOP; A4, 20 mm margins, `variablelist.as.blocks` on |

Result: 14 pages, 341 internal links, no content lost.

The NIST example is small. It has 1 implemented requirement (au-1), 6
components, 1 inventory item and 5 parties. A real SSP has hundreds of
requirements, so any reading problem at this size will be far worse in a real
one.

## Reference documents

| Document | Source | SHA-256 (first 16) |
|---|---|---|
| NIST SP 800-18 Rev. 2, *Developing Security, Privacy, and C-SCRM Plans for Systems*, June 2026 | https://doi.org/10.6028/NIST.SP.800-18r2 | `640f9124469f285f` |
| NIST SP 800-18r2 supplemental, *System Security Plan Outline Example*, June 2026 | https://csrc.nist.gov/files/pubs/sp/800/18/r2/final/docs/sp800-18r2_system_security_plan_outline_example.docx | `6cf8946c6b3e8acd` |
| ASD Blueprint for Secure Cloud, *System Security Plan Documentation, Template* (ISM June 2026) | https://blueprint.asd.gov.au/security-and-governance/system-security-plan/ | `589e563bcc6bdb62` |
| ASD Blueprint, *System Security Plan Annex Template (June 2026)* | https://blueprint.asd.gov.au/security-and-governance/annex/ | `a82b140bc4be2a69` |

NIST publications are public domain. No licence was found for the ASD files,
so this review records only their structure: headings, table columns and value
lists. It copies none of their text.

The FedRAMP SSP template could not be fetched: the template URLs returned 404
and automate.fedramp.gov did not resolve. It is not used here.

### Published system security plans

Most SSPs are controlled documents, marked FOUO, CUI or higher, so few are
public. A search on 2026-12-28 found these real ones:

| Plan | What is public | Use here |
|---|---|---|
| [FBI Investigative Data Warehouse SSP](https://www.eff.org/files/filenode/foia_idw/20080508_idw01.pdf) (2003–2004, released under FOIA to EFF) | 88 scanned pages from several plan versions, heavily redacted, poor OCR | Layout only: a marking banner at the top and bottom of every page; a running header with the system name, "System Security Plan", date and version; data sources set as tables (source, owner, classification) |
| [data.gov compliance (GSA)](https://github.com/GSA/datagov-compliance) | SSP sections 1–12 (architecture, boundary, diagrams) as Markdown and PlantUML, for a live system; CC0 | Structure and content of a real plan; not OSCAL, so not an input |
| [cloud.gov compliance docs (GSA)](https://github.com/cloud-gov/compliance-docs) | Policies per control family; archived; the SSP itself is not included | Little |
| [VA OSCAL SSP](https://digital.va.gov/security-excellence/va-first-to-submit-oscal-plan/) | An announcement only: a 426-page plan converted to OSCAL | Scale: a real SSP runs to hundreds of pages |

Other evidence that plans exist but are not published:
- A [DHS privacy impact assessment](https://www.dhs.gov/sites/default/files/publications/privacy-pia-uscgdsaid-december2019.pdf) cites an "OSD NIPRNet System Security Plan v1.8".
- The [NIPRGPT FAQ](https://www.dafcio.af.mil/Portals/64/NIPRGPT_FAQ_Distro%20A.pdf) says that system holds an ATO.

Left out:
- vendor sample SSPs, one of them marked as not to be disclosed;
- student and fictional SSPs;
- templates.

None of these is a real published plan.

SP 800-18r2 matters most here: it is NIST's own statement of what a system
plan contains. It names OSCAL, in a footnote, as the machine-readable way to
represent one. Under the rule "NIST definitions first", it is the first source
to compare against.

## Retrospective: what matters for consumption

What held:

- No content was lost, and every refusal was explicit.
- Links resolve: every `#uuid` and every uuid reference with a declared target
  is a working link.
- The result can be reproduced from pinned inputs.
- Oscal-docbook and Sheetfed stayed separate.

What a reader meets instead (pages 6, 7 and 10 show it most):

1. **The order follows the OSCAL model, not the plan.** The sections run
   metadata, import profile, system characteristics, system implementation,
   control implementation, back matter. The order and the titles are OSCAL's
   own (`Document Metadata`, `System Implementation`, `Control-based
   Requirement`). Both reference documents open with the system's name and
   overview, then status, then roles.
2. **Every value costs at least two lines.** A field becomes a term line and
   then an indented value line. An assembly with one member adds a level of its
   own: "Status / State / operational" is three lines for one fact. A responsible
   role is five lines. Control implementation goes four levels deep (statement,
   component, set parameter, value): page 10 holds about one requirement part.
3. **There are no tables.** Both references put their facts in tables: one row
   per system fact, one column per contact detail, one row per control (ASD
   annex: Identifier, Description, Responsible Entity, Implementation Status,
   Implementation Comments). The render has none. Properties and links print as
   DocBook XSL's default segmented list ("Property Name: … Property Value: …").
4. **Identifiers stand where names belong.** Component references print the
   raw uuid (`795533ab-…`), `#uuid` links print their authored text, and role
   ids print as tokens (`asset-owner`). A reader has no way to resolve
   `795533ab-…` to "Enterprise Logging, Monitoring, and Alerting Policy".
5. **The control text is missing.** The statement `au-1_smt.a` and the parameter
   `au-1_prm_1` mean nothing without the catalog text. That text is in the
   resolved profile (oscal-cli output), which is not yet an input.

## Style-only experiment

The first question is how much can change with Sheetfed job settings alone, with
no mapping change. Both settings below are documented DocBook XSL parameters,
and job styles are data under Sheetfed decision 0028.

| Job change | Result |
|---|---|
| `segmentedlist.as.table: 1` (properties and links as tables) | **Refused.** 3 overflows, each of exactly 10.9 pt. The document has exactly three links in three-column segmented lists, and all three have the same authored text, `#795533ab-9427-4abe-820f-0b571bacfe6d`, which has no break points. The match is inferred from the counts and widths, and has not been traced in the FO. |
| `variablelist.as.blocks` off (terms and values side by side) | **Refused.** 10 overflows; the cause has not been traced. |

Sheetfed was right to refuse both, since the PDF would have lost text off the
page edge. The finding is that **raw identifiers block tabular layout**. The
identifier item (4 above) therefore comes before any table, rather than being
a cosmetic fix.

Two follow-up renders, with tables on, showed that the printed text is the
problem, not the link:

| Variant | Result |
|---|---|
| Links removed; the uuid printed as plain text | **Refused**: the same 3 overflows |
| Each reference labelled as proposed under [References](#references-label-from-the-context-then-a-cross-reference) | **Published**: 14 pages, no overflows |

DocBook XSL can break the displayed text of an external link (`ulink.hyphenate`),
but it has nothing for internal links or plain identifiers. Breaking a uuid for
display only would need custom XSL, which Sheetfed job styles refuse (Sheetfed
decisions 0028 and 0033).

## Structure comparison

The table below lines up each SP 800-18r2 Table 1 element (21 elements, in
RMF order) with the OSCAL 1.2.3 SSP members whose formal names or
descriptions match it, then shows what the NIST example holds and where the
render puts it.

The OSCAL column is matched on the pinned metaschema's formal names,
descriptions and constraints. Neither SP 800-18r2 nor the outline contains
such a crosswalk, so the column must be checked before a decision cites it.

| SP 800-18r2 element | OSCAL 1.2.3 SSP member | In the NIST example | In the render |
|---|---|---|---|
| System Name and Identifier | `system-characteristics/system-name`, `system-name-short`, `system-id` | yes | §3, as terms |
| System Type | no dedicated member; some characteristics are props with NIST values (e.g. cloud service and deployment models) | props | §3 |
| System Overview | `system-characteristics/description` | yes | §3 |
| Role Identification and Responsible Personnel | `metadata/role`, `party`, `responsible-party`; `system-characteristics/responsible-party`; `system-implementation/user` | roles, parties | §1 and §4, as one section per role or party |
| System Information Types | `system-information/information-type` | yes | §3.1 |
| Laws, Regulations, and Policies | no dedicated member found | — | — |
| Authorization Boundary Description | `authorization-boundary` | yes | §3.4 |
| System Component Inventory | `system-implementation/component`, `inventory-item` | yes | §4, one section per component |
| Environment of Operation Diagrams | `authorization-boundary/diagram`, `network-architecture`, `data-flow` | no | — |
| System Categorization | `security-sensitivity-level`, `security-impact-level` | yes | §3, §3.2 |
| Control Implementation Details | `control-implementation` | 1 requirement | §5, four levels deep |
| System Plan Approval | no dedicated member found | — | — |
| Control Implementation Status | `by-component/implementation-status` | no | — |
| Information Exchanges Summary | `component[@type='interconnection']` (constraints in implementation-common, e.g. link rel `isa-agreement`) | no | — |
| Control Assessment Status | not in the SSP model (assessment results) | — | — |
| Remediation Actions | not in the SSP model (POA&M) | — | — |
| Digital Identity Acceptance Statement (optional) | no dedicated member found | — | — |
| System Authorization Decision | `date-authorized` ("The date the system received its authorization."); `leveraged-authorization` | no | — |
| System Operational Status | `status/@state` | yes | §3.3, three lines |
| System Plan Review Records | no dedicated member found | — | — |
| System Plan Change Records | `metadata/revision` | yes | §1.1, titled with the document's title |

Facts that follow:

- The SSP model covers most of the elements. NIST's operational status values
  match the OSCAL `status/@state` values one for one: under development,
  operational, undergoing a significant modification (`under-major-modification`)
  and disposal (`disposition`). OSCAL adds `other`.
- Five elements have no dedicated SSP member: laws and regulations, plan
  approval, the identity statement, review records and system type. Two more
  belong to other OSCAL models. A render cannot show what the OSCAL doesn't
  hold, and under the rule "only oscal-cli output as content" it must not add
  any.
- The NIST example leaves out several elements the model supports:
  implementation status, interconnections, the authorization date and the
  diagrams.

## Shape comparison

| What | NIST outline and ASD template | Render |
|---|---|---|
| Reading order | name, overview, status, roles, information types, boundary, exchanges, inventory, controls, artifacts, records (NIST); purpose, overview, roles, then per-topic controls (ASD) | OSCAL model order |
| System facts | ASD: a two-column table (System Name, System Classification, Operational Status) | term lines with indented values |
| Contacts | ASD: a table with columns Contact Name, Contact Phone, Contact Email | a section per party, nested terms per role |
| Inventory | NIST: a list of attributes per component, to be summarised | a section per component, nested terms |
| Controls | ASD annex: one row per control (Identifier, Description, Responsible Entity, Implementation Status, Implementation Comments); fixed status values (Not Assessed, Effective, Alternate Control, Not Implemented, Ineffective) | statement, then component, then parameter, four levels deep |
| Status values | NIST: four named states, defined | the token (`operational`) |

## What can change without opinion

Sorted by what each change needs.

**Sheetfed job settings (presentation; no mapping change).** These are
`segmentedlist.as.table` and the variable-list layout. Both are documented DocBook
XSL parameters, chosen by whoever writes the job. They are blocked until
identifiers print as text that can break.

**Mapping data from the pinned schemas (layer 1 or the fallback).**

- Label each reference from its context, then by cross-reference (backlog
  items 2 and 3). See [References](#references-label-from-the-context-then-a-cross-reference).
- An assembly that holds exactly one value in the document (for example
  `status` with only `@state`) could print as one entry. This changes a generic
  fallback convention, so it needs a rule that is written out and then tested
  on every model.
- Use-site formal names (backlog item 1).

**A standards source (layer 2), or a separate arrangement.** SP 800-18r2
Table 1 is a NIST publication. Under the layer rules it is a valid source for
layer 2, which would give the reading order and section titles of a plan. But
reordering the output away from the OSCAL document's order is a new kind of
decision, which the layers do not yet cover. It needs the project owner's
decision first: does presenting the same content in SP 800-18r2 order, or under
its headings, count as deviating from the OSCAL document?

Where such an arrangement would live, if it is wanted:

- **Not in Sheetfed's styles.** The stylesheet would need to know OSCAL, and
  Sheetfed knows none. Reordering would also need custom XSL, which job styles
  refuse (Sheetfed decisions 0028 and 0033).
- **Not in the semantic mapping.** The mapping says what each OSCAL item is in
  DocBook, and there is one answer. An arrangement is a view for a kind of
  reader, and several can be valid at once (SP 800-18r2, the ASD Blueprint), as
  with marking schemes. The mapping's scope, set on 2026-12-09, is also that
  "nothing is suppressed, grouped or reordered beyond what the Metaschema
  defines".
- **As a separate, sourced artifact.** DocBook 5.1 *assemblies* define a
  reading order and headings by reference to resources, apart from the content.
  DocBook XSL 1.79.2 ships a processor (`assembly/assemble.xsl`) that produces
  DocBook, so it stays on the XSL-FO print route (Sheetfed decision 0038).
  But oscal-docbook targets DocBook 5.0 (decided 2026-12-09, to match the
  DocBook XSL 1.79.2 stylesheets), and assemblies are 5.1. Whether 1.79.2
  handles them cleanly through FOP has not been tested.

**A second input.** The control text needs the resolved profile from oscal-cli
(backlog item 5).

**Not possible from the content.** These elements have no SSP member: laws,
plan approval, the identity statement and review records. NIST's example also
leaves out implementation status and interconnections.

## References: label from the context, then a cross-reference

Built 2026-12-28 as `general.uuid-reference` (layer 1). Each reference with the `uuid` datatype, or an
`href` that is `#` and a uuid, other than an object's own `uuid`, prints by the first of these
that applies:

1. **Text the author wrote stays as written.** A markup link keeps its own text. A link
   assembly's `text` prints in its own column; NIST defines it as "A textual label to associate
   with the link, which may be used for presentation in a tool."
2. **An identifier the author wrote becomes a DocBook `xref`, when the target is in the
   document.** An index NIST declares is tried first; identity by uuid comes after it, so a
   conditional index that finds no target still resolves. DocBook XSL writes the wording from the
   target, as it already does for parties ("Section 1.9, “Legal Department”"). Neither tool adds
   wording of its own.
3. **Otherwise, the authored value, unlinked, listed in the binding map's `unresolved` report.**

This refines the order first proposed, where the link's own text replaced its `#uuid`. A render
showed that rule printing each link's text twice in a table: once as the reference and again in
its Link Text column.

What it gives in NIST's `ssp-example`, tested as a render:

| Reference | Before | After |
|---|---|---|
| Component links with text (3) | `#795533ab-…` | Section 4.8, “Enterprise Logging, Monitoring, and Alerting Policy”, with the link's text beside it |
| `import-profile/@href` | `#b78aa3ec-…` | `[1]`, the bibliography entry's number |
| Component references in the control section (14) | `795533ab-9427-4abe-820f-0b571bacfe6d` | Section 4.8, “Enterprise Logging, Monitoring, and Alerting Policy” |

A parent's context was considered for references without text of their own,
and set aside. The parent is often not the target: `import-profile` would take
the plan's own title, though its target is the profile resource, and a
component reference in the control section would take the control identifier,
`au-1`.

Why step 3 is needed: in NIST's `oscal_leveraging-example_ssp`, three
references (`inherited/@provided-uuid` and two `satisfied/@responsibility-uuid`)
name objects that exist only in `oscal_leveraged-example_ssp`. Refusing missing
targets would refuse NIST's own example of an SSP that leverages another. The
one standard alternative is DocBook `olink`, which links between documents
through a target database built from both of them. That needs both documents
and a cross-document resolution step, which was set aside on 2026-12-28.

Limits:

- Step 3 revises oscal-docbook's rule `links.resolve-or-fail`, which refuses
  missing targets (decided 2026-12-09).
- In step 2 the authored uuid is no longer printed; it remains in the source
  map. This is a decision against printing the original value.
- The profile's `[1]` points to an untitled bibliography entry: the resource
  has no title in NIST's example (backlog item 7, and a report to NIST).
- With tables on, an external URL can still overflow a narrow column: DocBook
  XSL breaks a URL for display (`ulink.hyphenate`) only when the link has no
  text of its own, and the mapping gives each link its URL as text. Seen in a
  component-definition whose properties carry a namespace URL.

## The render as built (2026-12-29)

With `general.uuid-reference` and `general.identified-assembly` (0e0c77f) and
oscal-docbook 3a5990c, NIST's `ssp-example` (resource remarks deleted, as
labelled under [What was rendered](#what-was-rendered)) publishes at 10 pages,
down from 14, with no raw identifiers. Entities print as sections, labels sit
beside their values and properties and links are tables. That is the shape of
the FedRAMP SSP template's per-object key-value tables.

The Sheetfed job used only documented job fields and DocBook XSL parameters,
with no attribute sets, roles or stylesheets. Every value below differs from
its default, so each is recorded with its reason:

| Setting | Default | Render | Reason |
|---|---|---|---|
| `section.autolabel` | 0 | 1 | Numbered sections, as in SP 800-18r2's outline and the FedRAMP template |
| `section.label.includes.component.label` | 0 | 1 | Section numbers include the chapter number; a style choice |
| `bibliography.numbered` | 0 | 1 | Unnumbered, DocBook XSL labels an entry with its `abbrev`, else its `xreflabel`, else its id (`fo/biblio.xsl`, `biblioentry.label`). Resources have no `abbrev`, so a reference would print the generated id. See backlog item 8 |
| `segmentedlist.as.table` | 0 | 1 | Properties and links as tables, the FedRAMP key-value pattern |
| `variablelist.as.blocks` | 0 | 0 (default) | Labels beside values; DocBook XSL's own default |
| `page.size`, `page.margins` | Letter, 0.4in | A4, 20mm | A4 is the ISO size; 20mm is a convention with no source |
| `page.numbers` | off | on | A release needs contents page numbers |
| `target.date` | the current time | fixed | Reproducible output only; no effect on layout |
| `markings.classification` | none | UNOFFICIAL | Example marking; a real scheme belongs to the publishing organisation |

The job, as run:

```json
{
  "document": "ssp.xml",
  "styles": {
    "parameters": {
      "section.autolabel": 1,
      "section.label.includes.component.label": 1,
      "bibliography.numbered": 1,
      "segmentedlist.as.table": 1
    }
  },
  "page": { "size": "A4", "margins": "20mm", "numbers": true },
  "target": { "type": "pdf", "date": "2026-12-28T00:00:00Z" },
  "markings": { "classification": "UNOFFICIAL" }
}
```

## Order of work for the MVP

1. References labelled from the context, then by cross-reference, so tables
   become possible. **Done** (0e0c77f).
2. Tables for segmented lists, as a Sheetfed job setting, then checked
   against the overflow refusals. **Done** for the NIST SSP examples; see
   [The render as built](#the-render-as-built-2026-12-29).
3. A decision on reading order and headings: OSCAL order, or SP 800-18r2 as
   a sourced arrangement, kept apart from the mapping.
4. The resolved profile as a second input, for the control text.
5. The single-value assembly convention.
6. The rest of the backlog.

## Backlog (held, not dropped)

| # | Item | Status |
|---|---|---|
| 1 | Use-site formal names for impact levels ("Confidentiality Impact Level" in place of "Impact Level") | agreed, provided there is no inference or override |
| 2 | Component uuids (`by-component/@component-uuid`, `implemented-component/@component-uuid`) print as a cross-reference when the component is in the document. NIST 1.2.3 declares no index-has-key for them. | built: identity reference (`general.uuid-reference`) |
| 3 | `#uuid` link text: the link's own text, else a cross-reference, else the authored value unlinked | built as described under References. A dangling `linkend` is invalid DocBook (an IDREF), so a missing target prints unlinked and is reported, which revises `links.resolve-or-fail`. |
| 4 | The `placement:…resource#remarks` clash refuses 4 of 5 NIST SSP examples | open |
| 5 | Resolved catalog or profile as a second input | needed for the control text |
| 6 | `segmentedlist.as.table` and nesting | tables done; identified assemblies print as sections (`general.identified-assembly`, a convention); single-value collapse open |
| 7 | Raw timestamps, the date printed twice, the revision section titled like the document, and bibliography entry 1 untitled | open |
| 8 | Bibliography labels depend on `bibliography.numbered`: without it a reference to a resource prints its generated id. Mapping a resource title to `abbrev` would be inference, not a stated equivalence | open; numbering used meanwhile |
| 9 | `general.identified-assembly` is a convention. It needs a standards source (layer 2) or narrowing to what NIST states, if it is to stand as fact | open |

Upstream reports still to file with NIST:
- U+E002 in place of "ft" in `ifa_ssp-example`;
- no index-has-key constraint for component uuids;
- the remarks clash that blocks the examples.
