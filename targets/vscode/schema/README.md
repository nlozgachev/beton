NOTE: `upstream-keys.txt` is extracted from VS Code 1.149 — every colour id registered by the
workbench bundle's registration function, plus the colours contributed by the bundled `git`
extension (registered outside the platform). `targets/vscode/src/upstream.ts` documents the
extraction command. `debugColors.ts` and `testingTheme.ts` are vendored verbatim from the
microsoft/vscode source for reference; they are not read by the pipeline.
