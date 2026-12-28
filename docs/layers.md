# Mapping layers

Status: **proposed, not built** (2026-12-28). This page records the design and
every consideration raised so far. The current generator still builds the
mapping from a single `decisions/decisions.json`.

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
| 1, rules from declared definitions (uuid → `xml:id`, references → links) | To decide when building | The rule is written once and applied mechanically. `LogicalReasoning` means "inferences made by a logical reasoner", which these rules are not. Candidates are `CompositeMatching`, or `ManualMappingCuration` with `curation_rule`, which records that a person wrote the rule. |
| 1, semantic matches (NIST text read against DocBook text) | `ManualMappingCuration` | The sources are OSCAL and DocBook only, so they belong in layer 1. But a person compared the texts, and SSSOM defines this justification as "performed by a human agent and based on human judgement and domain knowledge". The layer is pure in its sources; the justification says how each entry was made. There are 10 such treatments in each model. |
| 2 | `BackgroundKnowledgeBasedMatching` where the target SSSOM version allows it, else `ManualMappingCuration` with `curation_rule_text` citing the source | SEMAPV (v2026-06-02) defines it as exploiting "background knowledge from external resources". SSSOM's development schema allows it, but the released SSSOM 1.0.0 does not. |
| 3 | `ManualMappingCuration`; `MappingReview` when someone else confirms it | |

### SKOS checks we can run

- `exactMatch` is transitive and a sub-property of `closeMatch`. `closeMatch` is
  not transitive, "to avoid the possibility of 'compound errors'". Only exact
  matches may be chained through another mapping.
- `exactMatch` is disjoint with `broadMatch` and `relatedMatch`. An entry that
  is both is an error.

## What moves where

The current mapping, by rule kind, counted in the generated mappings for OSCAL
1.2.3:

| | Component | SSP | Proposed home |
|---|---|---|---|
| Source fact (uuid → `xml:id`, references → links) | 25 | 39 | Layer 1 |
| Semantic (NIST text read against DocBook text) | 10 | 10 | Layer 1, justified as manual curation |
| Convention (generic sections, entries, lists) | 238 | 377 | Fallback, except conventions that are choices |
| Open clashes | 12 | 14 | Dangling: layer 2, layer 3 or the fallback's clash rule |

Also to place:

- **The three accepted review proposals** (`name-fields-title`, `resource-title`,
  `protocol-name-systemitem`, commit f88de77). The name search found them and
  the schema checks passed, but the meaning answers were written by a person, and
  for name fields that answer was "partly". They are a `closeMatch` at best.
  They stay in layer 1 only if a name match plus passing schema checks counts as
  computed; otherwise they move to layer 3.
- **The `noMatch` entries** and their failed questions. The failed questions are
  judgements, so the entries become `NoTermFound` entries with a justification.
- **The provisional clash treatments** in `decisions/open.json`. They are
  opinions unless they become the fallback's clash rule.

## Effects on the output

- Anything that leaves layer 1 takes the fallback until layer 2 or layer 3
  decides it.
- Some PDFs change back. For example, revisions in the NIST SSP example return
  from numbered sections titled with the revision's title to the generic
  "Revision History Entry".
- oscal-docbook's test assertions for f88de77 change again.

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
