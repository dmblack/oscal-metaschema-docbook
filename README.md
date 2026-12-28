# oscal-metaschema-docbook

Generated mapping files from OSCAL to DocBook 5.0, one set for each OSCAL release.

[oscal-docbook](https://github.com/dmblack/oscal-docbook) uses these files to transpile OSCAL content into DocBook. This project holds no transpiler: its output is data.

**Status:** generating. OSCAL v1.2.3 component-definition and system security plan mappings are in [mappings/v1.2.3](mappings/v1.2.3). Each lists its open clashes, places where a person still has to decide. oscal-docbook's first transpiler reads these files.

## Intent

Each mapping file lists every definition in one OSCAL release's model, such as a component-definition or a system security plan. For each definition it gives:

- the DocBook element the definition becomes;
- the rule that decides it.

The files are generated, not written by hand. The generator reads three inputs:

- **The OSCAL definitions.** NIST's published metaschema, through [oscal-metaschema-typescript](https://github.com/dmblack/oscal-metaschema-typescript).
- **The DocBook definitions.** The DocBook 5.0 schema: what each element means, and where it may appear.
- **The recorded decisions.** Where a NIST definition matches a DocBook definition, such as `back-matter` and `bibliography`, the match is a recorded decision, with its source. The generator applies decisions. It does not make them.

Every OSCAL definition takes the DocBook element whose definition describes the same thing. A definition with no match takes the general rule for its kind. Nothing else decides a mapping.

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
- a clash is found that [decisions/open.json](decisions/open.json) does not record, or that file records a clash that no longer occurs.

A clash is a place where the rules and DocBook's schema disagree, or where the rules leave a choice to a person. Kinds of clash:

- **placement:** an element DocBook does not allow where the rules put it;
- **content:** content DocBook does not allow inside an element;
- **order:** DocBook places a section's blocks before its subsections, but the model does not;
- **name-field:** a title or name field not yet decided as the object's name.

A clash is never resolved in the generator. It is resolved by recording a decision, or it stays open in `open.json` with a note on what is to decide.

An open clash may carry a **provisional treatment** in `open.json`, so that converted documents can be reviewed before the decision is made. A provisional treatment gives its reason, and the generator checks it against the DocBook schema like any other treatment. The clash stays open, and a converter reports each place it applied one. Without a provisional treatment, a converter refuses a document that reaches a placement or order clash, or a content clash with content the element cannot hold. At a name-field clash it keeps the generated treatment and reports it as undecided.

A new OSCAL release is a new set of files. Comparing two releases shows exactly which mappings changed.

## Inputs

[sources.lock.json](sources.lock.json) pins every input:

- **OSCAL:** for each release, the oscal-metaschema-typescript package and version, and the models generated. The generator refuses an installed package that differs from the pin.
- **DocBook:** [vendor/docbook/5.0/docbook.rng](vendor/docbook/5.0/docbook.rng), unmodified from the DocBook 5.0 archive at archive.docbook.org, with the archive's URL and both checksums. The file carries its own copyright and permission notice.
- **Decisions:** [decisions/decisions.json](decisions/decisions.json) is data, not code. It holds:
  - the general rules by kind of definition;
  - the name fields;
  - each match between a NIST definition and a DocBook definition, with the reason;
  - definitions considered and found to have no match;
  - the rules a converter applies to each document;
  - deferred work.

## Output format

Each `mappings/<release>/<model>.json` has the format `oscal-metaschema-docbook/1`:

- `inputs`: the OSCAL package and model, the DocBook schema checksum, the checksums of both decision files and the generator's file checksums;
- `root` and `rootKey`: the root definition and the JSON member that holds it;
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

## Scope

This project does not:

- convert OSCAL documents. oscal-docbook does that, using these files;
- validate OSCAL. Input to oscal-docbook is output from oscal-cli;
- decide presentation: page layout, fonts, numbering or which elements a stylesheet prints. Those belong to whoever publishes the DocBook.

## Licence

MIT. See [LICENSE](LICENSE).
