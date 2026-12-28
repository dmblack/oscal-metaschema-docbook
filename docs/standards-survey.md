# Survey: publishing and mapping practice

Retrieved 2026-12-28. This survey looks at what other technical publishing
pipelines and mapping standards do, and what this project can learn from
them. Its findings feed the design in [layers.md](layers.md) and are candidate
sources for layer 2 (standards).

Each finding gives what the source says, how it was read, and the lesson for
us. "Read from source" means the text was fetched and quoted. "Secondary" means
the claim comes from a summary, vendor documentation or an encyclopaedia, and
should be checked against the source before a decision cites it.

## Retrospective

What we set out to achieve:

- results that are facts, not opinion;
- results anyone can reproduce;
- no content lost;
- two separate steps (oscal-docbook, then Sheetfed);
- NIST definitions first, then DocBook definitions.

What held:

- The OSCAL and DocBook facts are generated from pinned inputs.
- The checks caught every planted error, including false claims, unanswered
  candidates and uncovered items.
- The two steps stayed separate.
- No content was lost.

Where it drifted:

- `decisions/decisions.json` mixes facts, choices and judgements in one file.
- The "computed" acceptance of three review proposals rested on meaning answers
  a person wrote ("partly" for name fields). It also changed the PDF: NIST's SSP
  revisions became numbered sections titled with the revision's title.
- Some conventions are choices, not neutral fallback. Rendering every URI as a
  link is the open "uri vs link" question.
- The provisional clash treatments and the failed questions on `noMatch`
  entries are judgements.

What other practice offers that we lacked:

- a recorded match type, instead of a yes/partly answer;
- a fixed vocabulary for how each mapping was made;
- precedence by layers that never edit the base.

## Mapping standards

### SSSOM (Simple Standard for Sharing Ontological Mappings)

Read from source: the LinkML schema at tag v1.0.0
(`src/sssom_schema/schema/sssom_schema.yaml`, sha256 `dde9bd0a…252ae1`), and
the `master` branch at 9dd6a0e (2026-12-23). Licence BSD-3-Clause.

- **Required fields:** a mapping requires `predicate_id` and
  `mapping_justification`. A mapping set requires `mapping_set_id` and
  `license`. In absence of a licence, SSSOM assumes "no license".
- **The justification** is "an action (or the written representation of that
  action) of showing a mapping to be right or reasonable". In 1.0.0 it must be
  one of: `MappingReview`, `ManualMappingCuration`, `LogicalReasoning`,
  `LexicalMatching`, `CompositeMatching`, `UnspecifiedMatching`,
  `SemanticSimilarityThresholdMatching`, `LexicalSimilarityThresholdMatching`,
  `MappingChaining`.
- **The development schema** (`master`, released only as 1.1.0 alpha tags) also
  allows `BackgroundKnowledgeBasedMatching`, `StructuralMatching` and
  `InstanceBasedMatching`.
- **Provenance fields:** `author_id` ("responsible for asserting the mappings"),
  `reviewer_id` ("reviewed and confirmed the mapping"), `creator_id` ("put the
  mapping in its published form"), `mapping_date` ("the date the mapping was
  asserted"), `mapping_tool` and its version, `subject_source_version` and
  `object_source_version`.
- **Curation rules:** `curation_rule` and `curation_rule_text` record "a
  (potentially) complex condition executed by an agent that led to the
  establishment of a mapping".
- **Negation:** `predicate_modifier: Not` means "subject_id is not a
  predicate_id match to object_id".
- **No match:** `sssom:NoTermFound` "can be used in place of a subject_id or
  object_id when the corresponding entity could not be found. It SHOULD be used
  in conjunction with a corresponding subject_source or object_source".
- **Cardinality:** `mapping_cardinality` (`1:1`, `1:n`, `n:1`, `1:0`, `0:1`,
  `n:n`) is "a convenience field that should be derivable from the mapping set".
- **Entity types:** the `entity_type_enum` names OWL, SKOS and RDF types only.

Lessons:

- Record how each mapping was made, on the mapping itself, from a fixed
  vocabulary.
- Record non-matches as entries, not gaps.
- Pin the source versions on every mapping.
- Neither OSCAL definitions nor DocBook elements have per-term IRIs, so we
  would need our own documented prefix scheme.

### SEMAPV (Semantic Mapping Vocabulary)

Read from source: `semapv-terms.tsv` at release v2026-06-02 (sha256
`c6ded8ea…c05d85`). Licence CC0 1.0, as declared in `semapv-metadata.owl`.

| Term | Definition |
|---|---|
| `LexicalMatching` | "A matching process based on a lexical comparison between one or more syntactic features of the subject with one or more syntactic features of the object." |
| `LogicalReasoning` | "A matching process based on the inferences made by a logical reasoner." |
| `CompositeMatching` | "A matching process based on multiple, possibly intertwined, matching approaches." |
| `BackgroundKnowledgeBasedMatching` | "A matching process that exploits background knowledge from external resources, commonly referred to as background knowledge resources." |
| `ManualMappingCuration` | "A matching process that is performed by a human agent and is based on human judgement and domain knowledge." |
| `MappingReview` | "A process that is concerned with determining if a mapping 'candidate' (otherwise determined) is reasonable/correct." |
| `MappingChaining` | "A matching process based on the traversing of multiple mappings." |
| `StructuralMatching` | Listed with no definition. |

Lesson:

- Our layers map onto these terms: lexical matching for the name search,
  background knowledge for standards, manual curation and review for people.
  The layers say which sources may be used; the justification says how the
  entry was made. A layer 1 entry can still be manual curation, because
  someone read NIST and DocBook text.

### SKOS mapping properties

Read from source: the SKOS Reference, W3C Recommendation 18 August 2009
(sha256 `3aa00cd1…69e4c`). The SKOS Primer (W3C Note, same date) was read
through a fetch agent.

- **`closeMatch`:** "used to link two concepts that are sufficiently similar
  that they can be used interchangeably in some information retrieval
  applications."
- **`exactMatch`:** "used to link two concepts, indicating a high degree of
  confidence that the concepts can be used interchangeably across a wide range
  of information retrieval applications."
- **`broadMatch` and `narrowMatch`** "are used to state a hierarchical mapping
  link between two concepts". **`relatedMatch`** "is used to state an
  associative mapping link".
- **Relations between the properties:**
  - `exactMatch` is a sub-property of `closeMatch` and is transitive (S45).
  - `relatedMatch`, `closeMatch` and `exactMatch` are symmetric (S44).
  - `exactMatch` is disjoint with `broadMatch` and `relatedMatch` (S46).
  - "In order to avoid the possibility of 'compound errors' when combining
    mappings across more than two concept schemes, skos:closeMatch is not
    declared to be a transitive property."

Lessons:

- Replace our yes/partly meaning answer with a SKOS match type.
- Chain only exact matches.
- Check the disjointness rule.

### Library of Congress crosswalks (MARC and Dublin Core)

Secondary (search summaries of the LoC pages).

- The 2008 MARC-to-Dublin Core crosswalk includes only elements "considered
  useful for broad cross-domain resource discovery".
- Where one MARC field could map to more than one element, "a decision may need
  to be made".
- Round-trip mapping is not expected.

Lessons:

- Crosswalks state their losses and their one-to-many choices openly.
- Our rule is stricter: no content is lost, which the fallback guarantees.
- Whether a round trip is a goal is an open question (see layers.md).

## Publishing pipelines

### DITA specialisation and generalisation

Secondary (OASIS DITA 1.2 and 1.3 pages, and Arbortext documentation, as
search summaries).

- The `@class` attribute lists an element's ancestry from most general to most
  specific, and "that ordering is what makes generalization possible".
- A processor that does not know a specialised element processes it as its base
  type. Arbortext advises leaving specialised elements unstyled "and allow the
  fallback processing to apply styling".
- Generalisation may keep the `@class` values unchanged, preserving the most
  specialised form.

Lesson:

- The generic fallback is part of the architecture, not a curated mapping.
- Fallback output keeps the original identity.

### DocBook XSL customisation layers

Secondary (DocBook Cookbook, Sagehill's *DocBook XSL: The Complete Guide* and
the xslTNG guide, as search summaries). These are the stylesheets this pipeline
already uses.

- "Refrain from editing the original stylesheets! Always write a customization
  layer."
- A layer imports the stock stylesheet, and its templates win by import
  precedence, which "is stronger than the match priority".
- The xslTNG guide gives three levels of effort: change parameters, write a
  customisation layer, or change the implementation.

Lesson:

- Layers above the base never edit it, and precedence is explicit.

### S1000D business rules (BREX)

Secondary (PTC, RWS and Markup UK pages, and a practitioner's slides). The
S1000D specification itself was not read.

- **Project rules are kept outside the schema** in a BREX data module, so that
  data modules can be validated automatically by a BREX checker.
- **Every data module must reference its BREX.**
- **Rules can carry a severity** (Issue 4.2).
- **Rules are documented as well as checked.** Issue 4.2 adds a Business Rules
  Document data module that documents the rules "in a conceptual form, with
  descriptions and examples". It lists Business Rules Decisions that a BREX can
  reference.
- **One practitioner disagrees.** Their slides say the layered business-rules
  paradigm "does not work in the real world" in some cases.

Lessons:

- Every published mapping should name the rule set and version it was produced
  under.
- Keep decisions readable by people (our `.md`) and checkable by machine (our
  checks), and link the two.
- Layering has critics, which is a reason to keep the layers few and their
  boundaries checked.

### JATS4R

Secondary (jats4r.niso.org pages, as search summaries).

- **Who writes them:** recommendations are drafted by a subgroup and signed off
  by a five-person steering committee.
- **Public review:** each draft is held open for public comment for one month.
- **Versioning:** set rules decide when the version number changes.
- **Scope rules:**
  - subgroups start from existing tagging practice;
  - they write no recommendations for draft DTD versions;
  - they stay within the current JATS version and avoid "serious tag abuse".

Lessons, for layer 3:

- a review process with sign-off and versioned decisions;
- decisions made against released DocBook only;
- no schema-valid but meaning-abusing markup.

### Pandoc

Secondary (search summaries quoting copies of the Pandoc manual).

- Pandoc's intermediate representation "is less expressive than many of the
  formats it converts between".
- Conversions from richer formats "can be expected to be lossy".
- It preserves structure, not formatting details.

Lesson:

- A general intermediate model loses information. This project maps OSCAL
  straight to DocBook, using both schemas, and keeps everything else through
  the fallback.

## Documentation standards (candidates for layer 2)

These are ISO and IEC/IEEE standards. They are paywalled, so their text cannot
be vendored, and a decision citing them cannot be checked by everyone. That
limits their use in a layer that must be reproducible. Possible uses are
citations by clause, with the decision checkable from the open parts, or
preferring openly available sources.

- **ISO 2145:1978**, numbering of divisions in written documents. Secondary
  (ISO catalogue, free older texts, Wikipedia).
  - Arabic numerals, with a full stop between levels.
  - Wikipedia says a trailing full stop after the last number does not conform.
  - Confirmed as current in 2026.
  - Relevant to section numbering, which is a Sheetfed and DocBook XSL matter,
    not a mapping matter. DocBook XSL's autolabel prints "1.1." with a trailing
    full stop.
- **ISO 690:2021**, bibliographic references and citations. Secondary
  (ISO catalogue).
  - Covers references to all kinds of information resources, including
    datasets.
  - Relevant to back-matter resources rendered as a bibliography.
- **ISO/IEC/IEEE 15289:2019**, content of life-cycle information items.
  Secondary (catalogue entries only).
  - Defines generic information item types.
  - Its required contents (for example date of issue, status, change history)
    were not confirmed.
- **IEC/IEEE 82079-1:2019**, information for use. Secondary (catalogue entries
  only).
  - Clause 7.2.1 covers identification of information for use.
  - Its wording was not read.
  - It applies only where another publication refers to it.

## Sources

- SSSOM schema v1.0.0: https://github.com/mapping-commons/sssom/blob/v1.0.0/src/sssom_schema/schema/sssom_schema.yaml
- SSSOM no-term-found discussion: https://github.com/mapping-commons/sssom/issues/245
- SEMAPV terms v2026-06-02: https://github.com/mapping-commons/semantic-mapping-vocabulary/blob/v2026-06-02/semapv-terms.tsv
- SKOS Reference: https://www.w3.org/TR/2009/REC-skos-reference-20090818/
- SKOS Primer: https://www.w3.org/TR/2009/NOTE-skos-primer-20090818/
- LoC MARC to Dublin Core crosswalk: https://www.loc.gov/marc/marc2dc.html and https://www.loc.gov/marc/marc2dc-2001.html
- DITA 1.3 `@class` rules: https://docs.oasis-open.org/dita/dita/v1.3/os/part1-base/archSpec/base/specialization-class-attribute.html
- DITA 1.2 generalisation: https://docs.oasis-open.org/dita/v1.2/os/spec/archSpec/generalize.html
- Arbortext specialised elements: https://support.ptc.com/help/arbortext/r71m060/en/styler/styler/help6501.html
- DocBook XSL customisation: https://sagehill.net/docbookxsl/CustomMethods.html, https://doccookbook.sourceforge.net/html/en/dbc.common.dbcustomize.html, https://xsltng.docbook.org/guide/2.5.0/ch-customizing.html
- S1000D BREX: https://markupuk.org/2018/webhelp/ar02s05s02.html, https://support.ptc.com/help/wnc/r11.2.0.0/en/Windchill_Help_Center/s1000d_solution_business_rules.html, https://www.slideshare.net/slideshow/practicalbusinessrulesdevelopmentanduse/64933722
- JATS4R process: https://jats4r.niso.org/recommendation-delivery-process
- Pandoc manual: https://pandoc.org/MANUAL.html
- ISO 2145: https://www.iso.org/standard/6937.html
- ISO 690: https://www.iso.org/standard/72642.html
- ISO/IEC/IEEE 15289: https://standards.ieee.org/ieee/15289/5789/
- IEC/IEEE 82079-1: https://webstore.iec.ch/en/publication/29075
