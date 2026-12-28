# oscal-metaschema-docbook

Generated mapping files from OSCAL to DocBook 5.0, one set for each OSCAL release.

[oscal-docbook](https://github.com/dmblack/oscal-docbook) uses these files to transpile OSCAL content into DocBook. This project holds no transpiler: its output is data.

**Status:** intent only. Nothing is generated yet.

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

The generator produces each mapping file with a readable table rendered from it. A check regenerates both and fails if:

- either one differs from what is committed;
- any definition has no decided rule;
- any DocBook element is placed where the DocBook schema does not allow it.

A new OSCAL release is a new set of files. Comparing two releases shows exactly which mappings changed.

## Scope

This project does not:

- convert OSCAL documents. oscal-docbook does that, using these files;
- validate OSCAL. Input to oscal-docbook is output from oscal-cli;
- decide presentation: page layout, fonts, numbering or which elements a stylesheet prints. Those belong to whoever publishes the DocBook.

## Licence

MIT. See [LICENSE](LICENSE).
