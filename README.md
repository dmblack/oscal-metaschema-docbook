# oscal-metaschema-docbook

Generated mapping files from OSCAL to DocBook 5.0, one set for each OSCAL release.

[oscal-docbook](https://github.com/dmblack/oscal-docbook) uses these files to transpile OSCAL content into DocBook. This project holds no transpiler: its output is data.

**Status:** generating. OSCAL v1.2.3 component-definition and system security plan mappings are in [mappings/v1.2.3](mappings/v1.2.3). Each lists its open clashes, places where a person still has to decide. oscal-docbook's first transpiler reads these files. A generated reverse review for each model, in [review/v1.2.3](review/v1.2.3), holds proposals awaiting decision.

## Principle

> Use OSCAL's declared meaning where it is known, preserve the original value and context, and use generic DocBook structures when an equivalence is not established.

In order:

1. Preserve the OSCAL datatype.
2. Find what the occurrence means from NIST's definition and constraints in its context.
3. Use a DocBook element when its schema definition and allowed content match that meaning.
4. Otherwise use a generic DocBook structure that keeps the authored value and its source identity.

Every rule is recorded as one of three kinds:

- **source fact:** carries something NIST declares, such as an identifier or a reference, without adding meaning;
- **semantic:** NIST's description of the OSCAL construct and the DocBook schema's definition of the element describe the same thing. Both texts are generated into the mapping, so the claim can be read and checked;
- **convention:** a generic DocBook structure applied consistently where no equivalence is established. A choice, not a fact.

A match is judged by five compatibility questions, recorded in [decisions/decisions.json](decisions/decisions.json):

- does the DocBook element cover the full meaning?
- can it hold every valid form of the content?
- does it preserve relationships and authored values?
- does it work in every occurrence context?
- what happens in ordinary DocBook processing?

A considered element that is rejected names the questions it fails.

## Intent

Each mapping file lists every definition in one OSCAL release's model, such as a component-definition or a system security plan. For each definition it gives:

- the DocBook element the definition becomes;
- the rule that decides it.

The files are generated, not written by hand. The generator reads three inputs:

- **The OSCAL definitions.** NIST's published metaschema, through [oscal-metaschema-typescript](https://github.com/dmblack/oscal-metaschema-typescript).
- **The DocBook definitions.** The DocBook 5.0 schema: what each element means, and where it may appear.
- **The recorded decisions.** Where a NIST definition matches a DocBook definition, such as `back-matter` and `bibliography`, the match is a recorded decision, with its source, in one of three layers. The generator applies decisions. It does not make them.

An OSCAL definition takes a DocBook element only when a layer's entry decides it. A definition no layer decides takes the generic fallback for its kind. Nothing else decides a mapping.

## Layers

The decisions come in three layers, applied in order. Each layer may decide only what every earlier layer left **dangling**: an item whose treatment is the fallback's, or that has an open clash. No layer may change what an earlier layer decided.

| Layer | File | Sources |
|---|---|---|
| 1, computed | [decisions/layer-1-computed.json](decisions/layer-1-computed.json) | The OSCAL definitions and the DocBook definitions only |
| 2, standards | [decisions/layer-2-standards.json](decisions/layer-2-standards.json) | Other sources: technical documentation publishing standards and mapping practice, each pinned in `sources.lock.json` under `standards` |
| 3, human | [decisions/layer-3-human.json](decisions/layer-3-human.json) | A person's decision, with the evidence relied on |
| Fallback | [decisions/fallback.json](decisions/fallback.json) | Shape-based conventions fixed in the generator, and the order rule for clashes |

The fallback is not a layer of decisions: it claims no equivalence, and keeps every value where nothing is decided. Its one clash rule wraps blocks that follow a subsection in a section, for every order clash. Placement, content and name-field clashes have no generic treatment, so a converter refuses an instance that reaches one until a layer treats it.

The generator builds each model three times: with layer 1, with layers 1 and 2, and with all three. The check compares the builds: a slot decided in an earlier build must be the same in the last, and a slot a later layer decides must have been dangling before it. A slot is a definition's treatments, or a flag's or member's placement, the element its value prints in, or its also-copy. A reference's rule belongs to its slot; whether it prints as `xref` or `link` follows the target's treatment, so it may change when a later layer decides the target.

Every entry carries an [SSSOM](https://github.com/mapping-commons/sssom) 1.0.0 record:

- **`predicate_id`:** a SKOS mapping property. An entry without recorded answers to the compatibility questions makes no claim about the kind of match (`skos:mappingRelation`). An entry from a review proposal takes `skos:exactMatch` or `skos:closeMatch` from the proposal's answers. A record that no DocBook equivalent was found is `skos:exactMatch` to `sssom:NoTermFound`.
- **`mapping_justification`:** how the entry was made, from the values the pinned SSSOM schema allows. Layer 1 entries are rules applied as written (`semapv:ManualMappingCuration`, with the rule as `curation_rule`). Layer 3 entries are `semapv:MappingReview` when a reviewer confirmed them, with the reviewer and date, or `semapv:ManualMappingCuration` when recorded but not yet reviewed.

Removing a layer 3 entry returns its items to the fallback. The design, the considerations behind it and the survey it rests on are in [docs/layers.md](docs/layers.md) and [docs/standards-survey.md](docs/standards-survey.md).

## Generation and checks

Requires Node.js 22.19 or later.

```sh
npm ci
npm run generate   # write mappings/<release>/<model>.json and .md
npm run check      # fail unless the committed files are current
npm test
```

The generator writes each mapping file, plus a readable table rendered from it. The check regenerates both, and it fails if:

- either one differs from what is committed;
- a decision in a layer file no longer applies to any definition, or a clash treatment to any clash;
- a clash is found that [decisions/open.json](decisions/open.json) does not record, or that file records a clash that no longer occurs;
- a layer changes what an earlier layer decided, or decides what an earlier layer had already decided;
- an entry's SSSOM record is missing or invalid: a predicate that is not a SKOS mapping property, a justification SSSOM 1.0.0 does not allow, a predicate that does not follow from the recorded answers, a reviewed entry without its reviewer and date, a layer 2 entry without a pinned source, or a target that is both an exact match and a broad, narrow or related one;
- a rule has no kind or reason, a semantic rule lacks NIST's description or DocBook's definition of what it pairs, or a no-match record names no failed question;
- the reverse review is incomplete or one of its checked claims does not hold (see below).

A clash is a place where the rules and DocBook's schema disagree, or where the rules leave a choice to a person. Kinds of clash:

- **placement:** an element DocBook does not allow where the rules put it;
- **content:** content DocBook does not allow inside an element;
- **order:** DocBook places a section's blocks before its subsections, but the model does not;
- **name-field:** a title or name field not yet decided as the object's name.

A clash is never resolved in the generator. It is resolved by recording a decision, or it stays open in `open.json` with a note on what is to decide.

An open clash may take a **treatment** from a layer (`clashTreatments`), and every order clash takes the fallback's order rule, so that converted documents can be reviewed before the decision is made. A treatment gives its reason, and the generator checks it against the DocBook schema like any other treatment. The clash stays open, and a converter reports each place it applied one; the mapping gives it as the clash's `provisional` treatment, with its layer. Without a treatment, a converter refuses a document that reaches a placement or order clash, or a content clash with content the element cannot hold. At a name-field clash it keeps the generated treatment and reports it as undecided.

A new OSCAL release is a new set of files. Comparing two releases shows exactly which mappings changed.

## Reverse review

[review/v1.2.3](review/v1.2.3) reads DocBook back against OSCAL, for each model. It is generated from:

- DocBook's classes, containment and enumerated attribute values, from the schema;
- what DocBook XSL prints on each title page, from its title-page specification;
- NIST's allowed-values constraints, with each value's description and whether other values are allowed;
- the proposals and findings recorded in [decisions/review.json](decisions/review.json).

Its scope is every definition the mapping leaves on general conventions only, and every part in an open clash. The check fails unless:

- each item in scope has a proposal or a recorded "no equivalent" finding;
- every DocBook element or enumerated attribute value whose name equals a word of the item's OSCAL name is answered, by a proposal or as considered and failing a named question;
- every proposal answers all five questions;
- every claim a proposal or finding makes, that DocBook allows or does not allow one element in another or that DocBook XSL prints or does not print an info element on a title page, holds against the pinned sources.

Notes are recorded statements a person reviews, and are not checked. The lexical search finds candidates; it cannot prove that DocBook has no equivalent under another name, which is why each finding lists what was considered.

A proposal is `proposed`, `accepted` or `rejected`. Nothing in the review changes a mapping: an accepted proposal takes effect when its decision is recorded as a reviewed layer 3 entry, naming the proposal. The check fails if an accepted proposal has no such entry, or an entry names a proposal that is not accepted.

**Acceptance rule (28 December 2026).** A proposal is accepted only when the name search found its DocBook element or attribute value for one of its OSCAL targets, and it fits with nothing left over: its content and preservation answers are both yes. Anything that needs a person's review stays proposed. The check enforces the rule.

The review is not part of the published package, which carries only the mappings.

## Design notes

- [docs/layers.md](docs/layers.md): the three-layer mapping (computed, standards, human-in-the-loop) with a generic fallback and per-entry SSSOM records: the design, every consideration raised, the choices made and what the build found.
- [docs/standards-survey.md](docs/standards-survey.md): what other publishing and mapping practice does, with sources, and a retrospective.
- [docs/consumption-review.md](docs/consumption-review.md): the SSP render against NIST SP 800-18r2, the ASD Blueprint and published SSPs: what a reader needs, what can change without opinion, and the held-back fixes.

## Inputs

[sources.lock.json](sources.lock.json) pins every input:

- **OSCAL:** for each release, the oscal-metaschema-typescript package and version, and the models generated. The generator refuses an installed package that differs from the pin.
- **DocBook:** [vendor/docbook/5.0/docbook.rng](vendor/docbook/5.0/docbook.rng), unmodified from the DocBook 5.0 archive at archive.docbook.org, with the archive's URL and both checksums. The file carries its own copyright and permission notice.
- **DocBook XSL:** [vendor/docbook-xsl/1.79.2/fo/titlepage.templates.xml](vendor/docbook-xsl/1.79.2/fo/titlepage.templates.xml), unmodified from the DocBook XSL 1.79.2 release archive, with the archive's URL and both checksums, and the distribution's [COPYING](vendor/docbook-xsl/1.79.2/COPYING) notice. Read only by the reverse review, to report what ordinary DocBook processing prints.
- **SSSOM:** [vendor/sssom/1.0.0/sssom_schema.yaml](vendor/sssom/1.0.0/sssom_schema.yaml), unmodified from the SSSOM repository at tag v1.0.0, with its [LICENSE](vendor/sssom/1.0.0/LICENSE) (BSD-3-Clause). The generator reads the allowed mapping justifications from it. The SKOS Reference and the SEMAPV terms are pinned by URL and checksum, not vendored.
- **Decisions:** data, not code.
  - [decisions/decisions.json](decisions/decisions.json), the register: the principle, the kinds of rule, the five compatibility questions, the layers and how a predicate is derived, the rules a converter applies to each document, and deferred work.
  - [decisions/fallback.json](decisions/fallback.json): the fallback conventions and the order rule.
  - The three layer files, each holding general rules, matches between a NIST definition and a DocBook definition, name fields, definitions considered and found to have no match (with the questions they fail), and clash treatments. Every entry carries its SSSOM record and reason.
  - [decisions/open.json](decisions/open.json): the open clashes, each with a note on what is to decide.
- **Review:** [decisions/review.json](decisions/review.json): the DocBook classes and elements the review enumerates, its proposals and its "no equivalent" findings.

## Output format

Each `mappings/<release>/<model>.json` has the format `oscal-metaschema-docbook/1`:

- `inputs`: the OSCAL package and model, the DocBook schema checksum, the path and checksum of each decision file, the SSSOM schema checksum, and the generator's file checksums;
- `principle` and `kinds`: the principle and the kinds of rule;
- `layers`: the layers in order, the layering rule, how a predicate is derived, and a summary: slots by layer, entries by layer, clashes by treatment, and the layer 3 entries not yet reviewed;
- `sssom`: the mapping set's SSSOM fields (`mapping_set_id`, `license`, `mapping_tool`, subject and object sources and versions);
- `root` and `rootKey`: the root definition and the JSON member that holds it;
- `rules`: each rule the mapping applies, with its layer, its kind, what it produces, the DocBook schema's definition of that, NIST's description of what a semantic rule maps, how many treatments use it, its reason and its SSSOM record;
- `nameFields`: each name field applied, decided or provisional, with its layer, its SSSOM record and NIST's description of the field;
- `definitions`: each assembly reached from the root, in model order, with:
  - its treatments: when it becomes which DocBook element, with which title or term, by which rule;
  - its flags and members, each with its datatype, count and DocBook treatment, and for a field with flags the JSON key of its value;
  - `clashes` on the definition (order and name-field) or on the part (placement and content), each with its treatment, as `provisional`, if any;
  - for a definition or part considered without a match, the closest elements, the questions they fail, and the SSSOM no-match record;
- `anchors`: the definitions NIST indexes, whose identifiers become `xml:id` values;
- `declinedConstraints`: NIST constraints the generator does not interpret, with the reason;
- `clashes`: every open clash;
- `docbook`: the DocBook elements used, with the schema's own documentation for each;
- `instanceRules` and `deferred`: rules a converter applies to each document, and work deferred.

The `.md` beside each file is the same content as tables, for review.

Each `review/<release>/<model>.json` has the format `oscal-metaschema-docbook-review/1`: its inputs, the principle and questions, DocBook's classes, containment and title pages, the scope with each item's lexical candidates and coverage, the proposals with their generated texts and checked claims, the findings, and NIST's allowed values for the model.

## Scope

This project does not:

- convert OSCAL documents. oscal-docbook does that, using these files;
- validate OSCAL. Input to oscal-docbook is output from oscal-cli;
- decide presentation: page layout, fonts, numbering or which elements a stylesheet prints. Those belong to whoever publishes the DocBook. The reverse review reports what DocBook XSL prints, as a fact about ordinary processing.

## Licence

MIT. See [LICENSE](LICENSE).
