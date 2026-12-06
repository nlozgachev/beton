# Beton themes

Beton and Beton Brut are VS Code colour themes. Most tokens sit in a narrow group of similar tones. Functions and methods take a hue of their own, and type names take a higher-contrast tone. Those two roles stand out from everything around them.

The design follows visual search research. Search is slower when a target looks like its surroundings, and faster when the surrounding items resemble each other (Duncan & Humphreys, 1989). Colour can produce pop-out, though only for particular combinations of target and distractor colours (D'Zmura, 1991; Treisman & Gelade, 1980). Evidence that syntax colouring improves reading is weaker than it looks: eye-tracking measures show little difference, and the preference for colour is largely subjective (Beelders & du Plessis, 2015). The palettes rest on the first two findings.

## Beton

![VS Code screenshots of oklch.ts in Beton Mahogany, Pine, and Linen](beton/hero.png)

Six variants with tinted backgrounds. Function names use one accent hue. Type names are white on dark variants and black on light ones. See [Beton](beton/README.md) for the palettes.

## Beton Brut

![VS Code screenshots of solve.ts in Beton Brut Lavender, Moss, and Marigold](beton-brut/hero.png)

Twelve variants on grey. Function names use one hue, or white and black in the two monochrome themes. Type names use a separate grey, lighter than body text on dark themes and darker on light. See [Beton Brut](beton-brut/README.md) for the palettes.

The screenshots show [the colour kernel](kernel/src/) in VS Code with its Modern Icons file icon theme.

## Install

Use the Node and pnpm versions pinned in [`.mise.toml`](.mise.toml). From the repository root:

```sh
pnpm install --frozen-lockfile
pnpm package
```

Open **Extensions: Install from VSIX…** in VS Code and choose `beton.vsix` or `beton-brut.vsix`. Both can be installed at the same time. Switch themes with **Preferences: Color Theme**.

Packaged README images point to GitHub. If you publish elsewhere, set another host with `--baseImagesUrl` when running `vsce package`. [VS Code publishing guide](https://code.visualstudio.com/api/working-with-extensions/publishing-extension)

## Development

Edit the palette anchors in [design/data](design/data/) and the shared ladder in [design/src](design/src/). The [resolver](ir/src/) derives surfaces and syntax roles in OKLCH. The [VS Code manifest](targets/vscode/manifest/vscode.keys.json) maps roles to editor colours and defines the checks for each state. The [terminal target](targets/terminal/) emits ANSI palette JSON.

| Command          | Effect                                                                                |
| ---------------- | ------------------------------------------------------------------------------------- |
| `pnpm generate`  | Regenerate theme JSON, palette tokens, terminal JSON, and each extension's theme list |
| `pnpm check`     | Typecheck, lint, format-check, test, and verify gates plus generated-file freshness   |
| `pnpm typecheck` | Check TypeScript                                                                      |
| `pnpm lint`      | Lint with oxlint                                                                      |
| `pnpm format`    | Format the repository with oxfmt                                                      |
| `pnpm test`      | Run colour math, solver, and theme regression tests                                   |
| `pnpm contrast`  | Refresh the editor contrast report                                                    |
| `pnpm golden`    | Refresh TextMate token snapshots and PNG palette grids                                |
| `pnpm heroes`    | Recapture both hero images in desktop VS Code on macOS                                |
| `pnpm logos`     | Render each extension's `icon.svg` into a 256 px PNG                                  |

`pnpm heroes` needs Iosevka and a desktop VS Code with Modern Icons. It opens a temporary profile and captures the current palettes. Pass `beton` or `beton-brut` for one image, or `--app` with a path to the VS Code bundle.

The build enforces a 4.5:1 contrast floor for editor text against the background, current line, and selection. Some accents and comments sit below it; the [contrast report](verify/reports/contrast.md) lists them. The checker simulates protanopia and deuteranopia with Viénot's method (Viénot et al., 1999). [WCAG reference](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html)

## References

- Duncan, J., & Humphreys, G. W. (1989). Visual search and stimulus similarity. _Psychological Review_, 96(3), 433–458. https://doi.org/10.1037/0033-295X.96.3.433
- D'Zmura, M. (1991). Color in visual search. _Vision Research_, 31(6), 951–966. https://doi.org/10.1016/0042-6989(91)90203-H
- Treisman, A., & Gelade, G. (1980). A feature-integration theory of attention. _Cognitive Psychology_, 12(1), 97–136. https://doi.org/10.1016/0010-0285(80)90005-5
- Beelders, T., & du Plessis, J. L. (2015). Syntax highlighting as an influencing factor when reading and comprehending source code. _Journal of Eye Movement Research_, 9(1). https://doi.org/10.16910/jemr.9.1.1
- Viénot, F., Brettel, H., & Mollon, J. D. (1999). Digital video colourmaps for checking the legibility of displays by dichromats. _Color Research & Application_, 24(4), 243–252. https://doi.org/10.1002/(SICI)1520-6378(199908)24:4%3C243::AID-COL5%3E3.0.CO;2-3

Licensed under [BSD-3-Clause](LICENSE).
