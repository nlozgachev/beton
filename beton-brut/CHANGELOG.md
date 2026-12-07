# Changelog

## 1.1.0

Coverage and readability pass. No palette intent changed: the same twelve
themes, the same function accents, the same grey ramp.

### Syntax highlighting

- Emphasis is back in Markdown. A global `fontStyle` reset was flattening every
  `markup.bold`, `markup.italic`, and `markup.strikethrough` run; the theme now
  states emphasis per rule (headings bold, italics italic, strikethrough,
  underlined links) instead of resetting it globally.
- Property keys now read as structure, not as type names. JSON keys and CSS/SCSS
  property names were falling into the type rule through
  `support.type.property-name`; they now take the keyword grey, while member
  access (`obj.prop`) stays body grey.
- YAML keys are no longer all one colour: plain scalars previously matched
  `string` and flattened the file into a single literal tone.
- HTML tags take the keyword grey and attribute names take the body grey,
  instead of relying on unstyled defaults.
- Diff files colour `+`/`-` lines and file headers with the palette's own added
  and deleted signals.
- `invalid`, `invalid.illegal`, and `invalid.deprecated` are styled (deprecated
  text is struck through) rather than inheriting the stock theme.
- The semantic layer grew from 18 selectors to 33: `namespace`, `enumMember`,
  `macro`, `decorator`, `event`, `modifier`, `label`, `selfKeyword`,
  `variable.readonly`, `*.defaultLibrary`, `deprecated`, and `*.declaration`.
  A declaration keeps the colour of the role it declares, so a symbol does not
  change hue when you jump to its definition.

### Readability

- Comments in the five coloured light themes (Marigold, Poppy, Lichen,
  Buddleia, Tulip) moved from `#BBBBBB` to `#AEAEAE`. They were below the
  project's own comment floor on the selection band (1.30:1 against 1.42) and
  are now 1.50:1 there and 1.84:1 on the background. They remain the quietest
  role in every theme: the ladder is comment 1.84, literal 3.47, body 5.56,
  keyword 8.35 on `#EAEAEA`, so nothing was promoted toward the code tones.

### Workbench

- 529 more VS Code colour keys are themed, taking coverage from 410 to 939.
  The visible gaps were the ones that had been falling back to stock colours:
  - Source-control gutter and minimap bars (`editorGutter.*`,
    `minimapGutter.*`) were rendering VS Code's stock green, blue, and red —
    visibly wrong in the monochrome themes.
  - `terminal.selectionBackground` was stock `#264F78`. Terminal selection,
    inactive selection, selection foreground, and the terminal cursor are now
    on the palette.
  - `symbolIcon.*` (all 33), outline and breadcrumb symbols.
  - Borders (`sideBar`, `activityBar`, `statusBar`, `titleBar`, `editorGroup`,
    `panel`, `tab.divider`), `tab.activeBorder`, `editorGroupHeader.tabsBorder`.
  - `commandCenter.*`, `settings.*`, `statusBarItem.*`, `extensionButton.*`,
    `menubar.*`, `notifications.*`, `welcomePage.*`, `keybindingTable.*`.
  - `editorOverviewRuler.*` (18 keys), `editorCodeLens.foreground`,
    `editorRuler.foreground`, `editorBracketPairGuide.*`, indent-guide rungs
    2–6, `editor.wordHighlight*`, `editor.symbolHighlight*`, and the marker
    navigation widget.
  - Notebook cells, chat panels, inline suggestions, inline edits, and the merge
    editor.
- The overall `foreground` fallback now resolves to the gated chrome foreground
  instead of the ungated `base` role, so unavoidable stock text sits above the
  quiet floor.

### Terminal palettes

- Bright ANSI variants are their own rung. `brightRed`, `brightGreen`, and the
  rest previously shipped identical to their normal counterparts, so the
  emphasis channel in `git`, `ls`, and prompt themes carried no information.
  Bright is now the same hue one step (7 L\*) further from the surface, still
  above the text floor. In the monochrome themes the 16 colours now span a
  coarse-to-fine grey ladder instead of repeating four values.

### Build

- The vendored VS Code colour registry was six releases stale: 326 ids against
  1,019 registered in 1.149. It also contained non-colour tokens (`fontSize.*`,
  `cornerRadius.*`, `workbench.action.*`), so the unassigned-key report was
  understating the gap. The registry is rebuilt from the registration function
  in the VS Code bundle plus the `git` extension's contributed colours;
  `pnpm generate` now names the 79 remaining keys, all of which are the
  experimental Agents window, the `modern*` UI skin, or the deliberately
  unassigned `contrastBorder`/`contrastActiveBorder`.
- `editor.selectionForeground` is no longer emitted: VS Code only honours it in
  high-contrast themes, so the entry was dead weight and its gate was measuring
  a colour that never painted.
- The contrast report is a checked build artifact. `pnpm check` now runs
  `pipeline/audit.ts --check`, so `verify/reports/contrast.md` cannot drift from
  the committed link in the README.

### Fixed

- The minimap was invisible in every theme. `minimap.foregroundOpacity` is not
  a colour: its alpha channel is an opacity multiplier applied to every glyph
  the minimap paints, and the stock default (`#000000ff`) is fully opaque. The
  first pass of this release themed it as a 6%-alpha black, which scaled the
  whole minimap down to 6% and made it disappear. The key is now deliberately
  unassigned and documented as an opacity multiplier rather than a palette
  colour.

## 1.0.0

First release.

- Twelve themes: Buddleia, Gardenia, Geranium, Hibiscus, Jasmin, Lavender, Lichen, Marigold, Moss, Poppy, Sunflower, Tulip.
- One accent hue for functions (white and black in the two monochrome themes); type names take a separate grey.
- Editor-independent palette JSON per theme in `tokens/`.

Licensed under BSD-3-Clause.
