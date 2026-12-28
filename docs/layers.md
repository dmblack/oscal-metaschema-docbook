# Mapping layers

Status: **built** (2026-12-28). This page records the design, every
consideration raised, the choices made, and what the build found. How to run
and check it is in the [README](../README.md#layers).

The survey of other publishing and mapping practice behind this design is in
[standards-survey.md](standards-survey.md).

## The layers

The mapping is built in three layers, applied in order. Each layer may only
decide an item that every layer before it left **dangling**: an item with no
established equivalence. No layer may change a decision made by an earlier one.

| Order | Layer | Sources it may use | Changes |
|---|---|---|---|
| 1 | Computed | The OSCAL definitions (metaschema, NIST text, allowed values) and the DocBook definitions (the 5.0 schema, *DocBook: The Definitive Guide* text, DocBook XSL behaviour) | Pure: regenerating from the same pinned inputs gives byte-identical output |
| 2 | Standards | Other sources: technical documentation publishing standards and practice, and mapping practice (DITA, DocBook XSL customisation layers, S1000D, JATS4R, SSSOM, SKOS, crosswalks, ISO documentation standards) | Only what layer 1 left dangling |
| 3 | Human-in-the-loop | A person's decision, with the evidence they relied on | Only what layers 1 and 2 left dangling |
| – | Generic fallback | Fixed in the generator | Only what no layer decided |

The fallback is not a layer of decisions. It is the floor that keeps every
value when nothing has been decided, in the same way that DITA processes an
unknown specialised element as its base type (see the survey).

## Rules

1. **Layer 1 is generated without reading layer 2 or layer 3 files.** A check
   regenerates it and compares bytes.
2. **Every layer 2 or layer 3 entry must name an item that is dangling** after the
   layers before it. If a later OSCAL or DocBook release lets an earlier layer
   decide that item, the entry becomes stale and the check fails, as unused
   decisions and stale clashes fail today.
3. **Every entry, in every layer, records how it was made** (see SSSOM fields below).
4. **The published mapping records where each treatment came from:** layer 1,
   2 or 3 (with the entry id), or the fallback.
5. **Fixes to layer 1 are made in the computation**, as a new version of the
   generator, never by an overlay. Pure does not mean correct: the
   DocBook-first experiment found about 40 false friends by name
   (`align=center`, `code`, `tag`). Layer 1 therefore admits only what its
   checks can establish.
6. **Sources outside the repository are pinned** in `sources.lock.json` (version,
   URL, sha256, licence) and vendored where their licence allows. A decision
   cites a text anyone can check. A paywalled standard cannot be vendored or
   quoted at length; see the survey for what that means for layer 2.

## The generic fallback

- **It holds only shape-based conventions:** a section for an assembly, an entry
  for a flag or field, a paragraph for prose. These are chosen once, by the
  DocBook definitions of those elements, and are fixed in the generator.
- **Conventions that are choices are not fallback.** For example, rendering every
  URI as a link is the open "uri vs link" question, so it belongs in layer 2 or
  layer 3.
- **The fallback needs a rule for clashes.** A clash is two OSCAL items competing
  for one DocBook slot, so a generic shape alone does not resolve it. Today
  there are 12 open clashes in the component model and 14 in the SSP. They carry
  a provisional treatment, mostly "wrap in a section". Without a fallback rule
  for clashes, oscal-docbook refuses documents that contain them. The current
  provisional treatment is generic and could become that rule.
- **Fallback output should keep the OSCAL identity** of the item (its formal name
  and definition), as DITA keeps the specialised `@class` value when it
  generalises.

## Recording each entry (SSSOM)

Each entry carries the SSSOM 1.0.0 fields that apply. The two that SSSOM requires
on every mapping are the predicate and the justification.

| Field | Use here |
|---|---|
| `subject_id` / `object_id` | The OSCAL item and the DocBook element or attribute. Neither OSCAL definitions nor DocBook elements have published per-term IRIs, so a documented prefix scheme of our own is needed, stated as ours. SSSOM's entity types (OWL, SKOS and RDF types) do not name XML schema elements; the closest is `rdfs resource`. |
| `predicate_id` | The SKOS match type: `exactMatch`, `closeMatch`, `broadMatch`, `narrowMatch` or `relatedMatch`. This replaces our yes/partly meaning answer with a recorded relation. |
| `predicate_modifier: Not` | A recorded non-match, such as a candidate the review rejected. |
| `mapping_justification` | How the entry was made (below). |
| `author_id`, `reviewer_id`, `mapping_date` | Who asserted it, who confirmed it, and when. Required in layer 3. These must not carry private details: role or account identifiers only. |
| `curation_rule`, `curation_rule_text` | The register rule id and its text, for entries made by applying a rule. |
| `mapping_tool`, `mapping_tool_version` | This generator and its version. |
| `subject_source_version`, `object_source_version` | The OSCAL release and the DocBook schema version. |
| `mapping_cardinality` | `1:1`, `1:n`, `n:1` and so on. SSSOM calls this a convenience field derivable from the set; a clash is an `n:1` case. |
| `comment`, `see_also` | Evidence, question answers, links to the review. |
| `sssom:NoTermFound` (as `object_id`) | An item with no DocBook equivalent: the item then takes the fallback. SSSOM says it should be used with `object_source`. |

The mapping set as a whole needs `mapping_set_id` and `license` (MIT).

### Justification by layer

| Layer | Justification (SEMAPV) | Notes |
|---|---|---|
| 1, name search | `LexicalMatching` | "A matching process based on a lexical comparison between one or more syntactic features of the subject with one or more syntactic features of the object." |
| 1, rules from declared definitions (uuid → `xml:id`, references → links) | `ManualMappingCuration`, with the rule as `curation_rule` and its text as `curation_rule_text` (chosen 2026-12-28) | The rule is written once and applied mechanically. `LogicalReasoning` means "inferences made by a logical reasoner", which these rules are not. Manual curation with the rule records that a person wrote the rule and the tool applied it. |
| 1, semantic matches (NIST text read against DocBook text) | `ManualMappingCuration` | The sources are OSCAL and DocBook only, so they belong in layer 1. But a person compared the texts, and SSSOM defines this justification as "performed by a human agent and based on human judgement and domain knowledge". The layer is pure in its sources; the justification says how each entry was made. There are 10 such treatments in each model. |
| 2 | `ManualMappingCuration` with `curation_rule_text` citing the source, while SSSOM 1.0.0 is the target (chosen 2026-12-28) | SEMAPV (v2026-06-02) has `BackgroundKnowledgeBasedMatching`, "background knowledge from external resources", which fits better. SSSOM's development schema allows it, but the released 1.0.0, which this project pins, does not. |
| 3 | `ManualMappingCuration`; `MappingReview` when someone else confirms it | |

### SKOS checks we can run

- `exactMatch` is transitive and a sub-property of `closeMatch`. `closeMatch` is
  not transitive, "to avoid the possibility of 'compound errors'". Only exact
  matches may be chained through another mapping.
- `exactMatch` is disjoint with `broadMatch` and `relatedMatch`. An entry that
  is both is an error.

## Choices made (2026-12-28)

- **The three accepted review proposals** (`name-fields-title`, `resource-title`,
  `protocol-name-systemitem`) are layer 3 entries. The name search found them
  and the schema checks passed, but a person wrote the meaning answers. The
  maintainer accepted them on 2026-12-28, so they are recorded as
  `semapv:MappingReview`, with the predicate their answers give:
  `skos:exactMatch` for resource titles and protocol names, `skos:closeMatch`
  for name fields (meaning "partly").
- **Rules applied as written** carry `semapv:ManualMappingCuration` with the rule
  as `curation_rule`.
- **SSSOM 1.0.0**, the released version, is the target.

## Where each decision sits

| | Entries | Notes |
|---|---|---|
| Fallback | 10 conventions, 1 clash rule | root, sections, entries, lists, prose, scalar values; every order clash wraps later blocks in a section |
| Layer 1, computed | 22 | 5 general rules (4 source facts: own uuid, indexed token, reference, also-literal; the ip-address datatype rule), 8 semantic matches, 5 name fields, 4 no-match records |
| Layer 2, standards | 0 | No current decision rests on another source |
| Layer 3, human | 12 | 8 reviewed (resource title, protocol name, 6 name fields); 4 recorded but not reviewed: `general.uri`, `match.resource-link`, and the two `bibliomisc` clash treatments |

Every entry without recorded answers is `skos:mappingRelation`: it asserts a
mapping and makes no claim about its kind. No match type was assigned by hand.

Slots by layer, from the generated mappings for OSCAL 1.2.3:

| | Fallback | Layer 1 | Layer 2 | Layer 3 |
|---|---|---|---|---|
| Component | 262 | 29 | 0 | 17 |
| SSP | 461 | 43 | 0 | 19 |

Open clashes: 12 in the component model, 14 in the SSP. The fallback's order
rule treats 4 and 6 of them, layer 3 treats 2 in each, and 6 in each have no
treatment, so a converter refuses an instance that reaches one.

## What the build showed

- **The output did not change.** oscal-docbook converted three documents with
  the layered mappings: the NIST SSP example with its one resource's remarks
  deleted, and the OSCAL Ops component definition and SSP. The DocBook was
  byte-identical to the output at f88de77, and the conversion logs matched.
  oscal-docbook's 61 tests pass. Apart from the added layer and SSSOM fields,
  the only change in the mappings is the order clashes' reason, which now comes
  from the one fallback rule.
- **Without layer 3, its items take the fallback.** In a layer-1 build, URI
  values print as plain values (`phrase role="uri"`), protocol names lose their
  `systemitem`, and the name-field clashes return. The tests check this.
- **A layer's own decisions can create clashes.** The clash on a link's media
  type occurs only because `match.resource-link` (layer 3) prints a link's parts
  in its bibliography entry. The check lets the layer that causes a clash treat
  it; it fails only when an earlier layer had already treated the clash.
- **References follow their targets.** The reference rule is layer 1, but whether
  a reference prints as `xref` or `link` depends on whether its target prints
  titled, which a later layer may decide. The check compares a reference's rule,
  not the element it prints as.

## Not yet built

- An SSSOM TSV file next to each mapping. It needs `subject_id` and `object_id`
  as CURIEs, so it waits on a documented prefix scheme for OSCAL definitions and
  DocBook elements.
- `mapping_tool_version`: the package version is 0.0.0, so the generator's file
  checksums in `inputs` identify the tool instead.

## Questions still open

- **One layer 3, or several?** Separate layer 3 files per environment could follow
  the per-environment marking schemes. But oscal-docbook makes no mapping
  decisions, so one published layer 3 in this repository is the default.
- **Publishing a standard SSSOM file** next to the mapping JSON, so other tools
  can read the mappings.
- **Round trip.** Crosswalk practice does not expect conversions to reverse. Our
  requirement is that no content is lost, which is stricter in one direction
  and says nothing about reversal. Whether reading OSCAL back from the DocBook
  (or a Document View from the PDF) is a goal is undecided.

## What the experiments showed

These ran in scratch only and changed nothing in the repository.

- **DocBook first:** enumerating DocBook's 362 elements and 401
  element-specific attribute values against OSCAL names filled 67 terms on 36
  elements. Seventeen were already decided or under review. The genuine new
  matches are `jobtitle`, `email`, the address parts (`city`, `state`,
  `country`), `caption`, `screenshot`, `filename` and `keyword`. About 40 were
  false friends. It reached 10 of 57 assemblies; the other 47 remained dangling,
  close to today's count of generic assemblies. DocBook first finds homes for
  values, not structure.
- **Structure:** scoring DocBook content models against OSCAL assemblies gave
  signals only for people and places: `address` (direct), `location` (DocBook
  holds a place's email and phone inside one `address`), `party` (`person`,
  `org`, `author` and `othercredit`, with `jobtitle` under `affiliation`), and
  `metadata` (`info`, by `revhistory` and `keywordset`). It cannot choose
  between the person-like elements, because party type and use decide that. It
  cannot see relations made by uuid or role-id references. It gives nothing for
  control implementations, system descriptions or inheritance. Names that
  differ but mean the same (`telephone-number`, `phone`) were missed.
