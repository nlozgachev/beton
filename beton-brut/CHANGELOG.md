# Changelog

## 1.1.1

Twelve border keys are left to VS Code, settling which unassigned keys the theme
takes. Key coverage goes from 939 to 917.

The theme signals state with colour changes — background bands, tints, washes —
and not with HC-style rules. 1.1.0 also themed the border keys that were still on
VS Code's defaults. Some of those keys have a `null` upstream default, which means
nothing is drawn until a theme gives them a colour: assigning one adds an element
rather than recolouring an existing one. Those are now left unassigned, because a
rule is not the signal this design wants.

- The active tab has no rule along its bottom edge (`tab.activeBorder`,
  `tab.unfocusedActiveBorder`). A line there separates the tab from the editor and
  loses the seam that makes an active tab read as continuous with the surface
  below it. The active tab is distinguished by three colour changes: a background
  band, a text step, and the `activeBorderTop` stripe, which points up into the
  strip where the eye already looks for it.
- Also left unassigned: `tab.hoverBorder` and `tab.unfocusedHoverBorder` (hover
  carries a background band), `editorGroupHeader.tabsBorder` (a rule across the
  whole strip), `sideBarStickyScroll.border`, `panelStickyScroll.border`,
  `editorGhostText.border`, `editorGhostText.background`,
  `notebook.outputContainerBorderColor`, `activityBar.activeBackground`, and
  `activityBarTop.activeBackground` (the active-state border already marks these;
  a second fill would double the cue).

- The rule is now enforced by the build. `targets/vscode/schema/null-default-keys.txt`
  lists the registered keys whose upstream default is `null`. A test fails if the
  manifest assigns a null-default `*Border`/`*Outline` key that is not on a short
  allowlist of deliberate signals (resize handles, focus rings, snippet tabstops,
  the debug toolbar edge), so the border policy holds without anyone remembering
  it.

### Fixed

- Git Graph ref pills are legible again. The pill background
  (`scmGraph.historyItemRefColor`) is a _badge_ colour — VS Code paints the ref
  label on top of it — but 1.1.0 pointed it at the function accent, a foreground
  tone, and put the muted chrome text on top: 1.46:1 in Pine, 2.03:1 in
  Gardenia. The pills now follow the theme's existing badge convention
  (`activityBarBadge`: the strong type tone with the surface colour as text),
  which lands between 6.8:1 and 16:1 in every theme. The companion text key,
  `scmGraph.historyItemHoverLabelForeground`, now declares the pill background
  as its surface, so the pair is gated instead of assumed.

### Fixed

- The theme no longer triggers VS Code's colour-key warnings. The editor validates
  every key in a theme against its own registration and logs two classes of
  warning; both were present:
  - **"Property … is not allowed"** — three ids did not exist:
    `editorOverviewRuler.findMatchHighlightForeground`,
    `editorCommentsWidget.commentDraftForeground`, and
    `terminalSymbolIcon.symbolTextForeground`. The last two were guessed from a
    sibling's name; only `editorOverviewRuler.findMatchForeground` and
    `terminalSymbolIcon.symbolText` are registered.
  - **"This color is no longer used"** — six deprecated ids were themed:
    `editorActiveLineNumber.foreground` (now `editorLineNumber.activeForeground`),
    `editorIndentGuide.background` and `editorIndentGuide.activeBackground` (now
    the `…1` rungs), `chat.inputWorkingBorderColor2` and
    `chat.inputWorkingBorderColor3` (now `chat.inputWorkingBorderColor1`), and
    `chat.voiceSpeakingGlow` (now `chat.voiceListeningGlow`). The replacements
    were already themed, so nothing loses colour.
- Both classes are now machine-checked. `schema/allowed-keys.txt` and
  `schema/deprecated-keys.txt` are extracted from the VS Code 1.149 sources —
  every `registerColor` id plus the colours contributed by bundled extensions.
  Two tests fail if the manifest declares an unregistered or deprecated id, so a
  key can no longer be invented by suffix or by analogy.

### Fixed

- Three more warnings are resolved: VS Code requires an alpha channel on 55 colour
  ids (those drawn over code or over another surface) and logs _"This color must
  be transparent or it will obscure content"_ for an opaque value.
  - Opaque overlays added in 1.1.0 are now translucent with a declared text host:
    `terminal.dropBackground`, `terminal.findMatchBackground`,
    `terminal.findMatchHighlightBackground`, `editor.rangeHighlightBackground`,
    `editor.wordHighlightStrongBackground`, `editor.wordHighlightTextBackground`,
    `editor.symbolHighlightBackground`, `editor.foldBackground`,
    `inlineEdit.*Background`, `chat.findMatch*Background`,
    `chat.requestBubble*Background`, `commandCenter.debuggingBackground`, and the
    `editorOverviewRuler` highlight markers.
  - Seven ids that had been opaque since 1.0.0 are fixed the same way:
    `editor.inactiveSelectionBackground`, `editor.selectionHighlightBackground`,
    `editor.wordHighlightBackground`, `editor.hoverHighlightBackground`,
    `editor.findRangeHighlightBackground`, `editor.findMatchHighlightForeground`,
    and `editorOverviewRuler.findMatchForeground`. These were live warnings on the
    first release, not new ones.
  - Chat request bubbles needed a polarity rule: a darker veil over a light chat
    field consumes the contrast body text needs, so on light themes the bubble is
    a _lighter_ surface than the field (5.1:1 text) while dark themes keep the
    subtle darker card (7.0:1).
- `schema/transparent-keys.txt` carries the extracted list, and a test fails if any
  emitted value on those ids lacks an alpha channel.

### Fixed

- `quickInput.list.focusBackground` is no longer emitted. VS Code deprecated it in
  favour of `quickInputList.focusBackground`, which the manifest already declares
  and gates for band distinctness — so the old id was a redundant duplicate that
  only produced a _"Please use quickInputList.focusBackground instead"_ warning.
  This one had been in the manifest since 1.0.0.
- The deprecated-key registry was incomplete, which is why the gate added in the
  previous entry did not catch it. The extraction tested for the word "deprecated"
  inside the fifth `registerColor` argument, but VS Code words that message
  several ways — `.deprecated`, `deprecation`, `deprecated<Name>`,
  `<Name>Deprecated`. It now keys on the presence of the argument itself. The
  registry holds 11 ids instead of 10, and every one is machine-rejected.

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
