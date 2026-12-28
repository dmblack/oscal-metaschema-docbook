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
- **The recorded decisions.** Where a NIST definition matches a DocBook definition, such as `back-matter` and `bibliography`, the match is a recorded decision, with its source. The generator applies decisions. It does not make them.

An OSCAL definition takes a DocBook element only when a recorded semantic match says the two definitions describe the same thing. A definition with no match takes the general convention for its kind. Nothing else decides a mapping.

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
- a decision in [decisions/decisions.json](decisions/decisions.json) no longer applies to any definition;
- a clash is found that [decisions/open.json](decisions/open.json) does not record, or that file records a clash that no longer occurs;
- a rule has no kind or reason, a semantic rule lacks NIST's description or DocBook's definition of what it pairs, or a no-match record names no failed question;
- the reverse review is incomplete or one of its checked claims does not hold (see below).

A clash is a place where the rules and DocBook's schema disagree, or where the rules leave a choice to a person. Kinds of clash:

- **placement:** an element DocBook does not allow where the rules put it;
- **content:** content DocBook does not allow inside an element;
- **order:** DocBook places a section's blocks before its subsections, but the model does not;
- **name-field:** a title or name field not yet decided as the object's name.

A clash is never resolved in the generator. It is resolved by recording a decision, or it stays open in `open.json` with a note on what is to decide.

An open clash may carry a **provisional treatment** in `open.json`, so that converted documents can be reviewed before the decision is made. A provisional treatment gives its reason, and the generator checks it against the DocBook schema like any other treatment. The clash stays open, and a converter reports each place it applied one. Without a provisional treatment, a converter refuses a document that reaches a placement or order clash, or a content clash with content the element cannot hold. At a name-field clash it keeps the generated treatment and reports it as undecided.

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

A proposal is `proposed`, `accepted` or `rejected`. Nothing in the review changes a mapping: an accepted proposal takes effect when its decision is recorded in decisions.json, naming the proposal. The check fails if an accepted proposal has no such decision, or a decision names a proposal that is not accepted.

**Acceptance rule (28 December 2026).** A proposal is accepted only when the name search found its DocBook element or attribute value for one of its OSCAL targets, and it fits with nothing left over: its content and preservation answers are both yes. Anything that needs a person's review stays proposed. The check enforces the rule.

The review is not part of the published package, which carries only the mappings.

## Design notes

- [docs/layers.md](docs/layers.md): the proposed three-layer mapping (computed, standards, human-in-the-loop) with a generic fallback, and per-entry SSSOM records. Proposed, not built.
- [docs/standards-survey.md](docs/standards-survey.md): what other publishing and mapping practice does, with sources, and a retrospective.

## Inputs

[sources.lock.json](sources.lock.json) pins every input:

- **OSCAL:** for each release, the oscal-metaschema-typescript package and version, and the models generated. The generator refuses an installed package that differs from the pin.
- **DocBook:** [vendor/docbook/5.0/docbook.rng](vendor/docbook/5.0/docbook.rng), unmodified from the DocBook 5.0 archive at archive.docbook.org, with the archive's URL and both checksums. The file carries its own copyright and permission notice.
- **DocBook XSL:** [vendor/docbook-xsl/1.79.2/fo/titlepage.templates.xml](vendor/docbook-xsl/1.79.2/fo/titlepage.templates.xml), unmodified from the DocBook XSL 1.79.2 release archive, with the archive's URL and both checksums, and the distribution's [COPYING](vendor/docbook-xsl/1.79.2/COPYING) notice. Read only by the reverse review, to report what ordinary DocBook processing prints.
- **Decisions:** [decisions/decisions.json](decisions/decisions.json) is data, not code. It holds:
  - the principle, the kinds of rule and the five compatibility questions;
  - the general rules by kind of definition, each with its kind;
  - the name fields;
  - each match between a NIST definition and a DocBook definition, with the reason;
  - definitions considered and found to have no match, with the questions they fail;
  - the rules a converter applies to each document;
  - deferred work.
- **Review:** [decisions/review.json](decisions/review.json): the DocBook classes and elements the review enumerates, its proposals and its "no equivalent" findings.

## Output format

Each `mappings/<release>/<model>.json` has the format `oscal-metaschema-docbook/1`:

- `inputs`: the OSCAL package and model, the DocBook schema checksum, the checksums of both decision files and the generator's file checksums;
- `principle` and `kinds`: the principle and the kinds of rule;
- `root` and `rootKey`: the root definition and the JSON member that holds it;
- `rules`: each rule the mapping applies, with its kind, what it produces, the DocBook schema's definition of that, NIST's description of what a semantic rule maps, how many treatments use it, and its reason;
- `nameFields`: each name field applied, decided or provisional, with NIST's description of the field;
- `definitions`: each assembly reached from the root, in model order, with:
  - its treatments: when it becomes which DocBook element, with which title or term, by which rule;
  - its flags and members, each with its datatype, count and DocBook treatment, and for a field with flags the JSON key of its value;
  - `clashes` on the definition (order and name-field) or on the part (placement and content), each with its provisional treatment if any;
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
