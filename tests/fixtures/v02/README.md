# Draft conformance fixtures

All dialogue/timing is original or synthetic. The proposal's five Rosetta Stone files are the main positive fixtures, plus the migrated Smart Porch script.

- valid: minimal authoring without participant boilerplate, untimed transcript, and annotation-only transcript with explicit absence.
- invalid: each filename begins with the required diagnostic code (for example, `REFERENCE--dangling.jml`). Other diagnostics may also occur.
- In-memory mutation tests exercise additional timing bounds, callback links, capture/absence contradictions, pending suggestions, overlapping speech, rights claims, syntax separation, and unsafe XML.

Run `python -m unittest discover -s tests -v`. Warnings are nonfatal, but must be examined before treating observations as confirmed. A passing validator does not authorize reuse or establish annotation truth.
