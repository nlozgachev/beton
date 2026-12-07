NOTE: `upstream-keys.txt` is extracted from VS Code 1.149 — every colour id registered by the
workbench bundle's registration function, plus the colours contributed by the bundled `git`
extension (registered outside the platform). `targets/vscode/src/upstream.ts` documents the
extraction command. `debugColors.ts` and `testingTheme.ts` are vendored verbatim from the
microsoft/vscode source for reference; they are not read by the pipeline.

`null-default-keys.txt` lists the registered ids whose upstream default is `null`. A null default
means VS Code draws nothing, so assigning such a key *creates* the element instead of recolouring
it — the difference between theming a border and adding one. `verify/test/pipeline.test.ts` fails
when the manifest assigns a null-default key whose name ends in `Border` or `Outline`, unless the
key is listed in `null-default-allowlist.txt` (pre-existing deliberate signals: focus rings,
resize handles, snippet tabstops).
