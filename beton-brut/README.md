# Beton Brut

Beton Brut keeps the surrounding syntax in shades of grey. Functions and methods take one accent hue, and type names take a separate grey: lighter than body text on dark themes, darker on light ones. Keywords and punctuation share another grey. Gardenia and Jasmin work the same way in monochrome, with white and black function names.

D'Zmura found that coloured targets pop out only under certain combinations of target and distractor colours (D'Zmura, 1991). That is why each variant has one hue and keeps everything else grey.

![VS Code screenshots of solve.ts in Beton Brut Lavender, Moss, and Marigold](hero.png)

## Themes

The dark variants use a near-black surface (`#0A0A0A`); the light variants use pale grey (`#EAEAEA`).

| Dark theme               | Function accent        | Light theme             | Function accent   |
| ------------------------ | ---------------------- | ----------------------- | ----------------- |
| **Beton Brut Gardenia**  | White `#FFFFFF`        | **Beton Brut Jasmin**   | Black `#000000`   |
| **Beton Brut Sunflower** | Amber `#E8A33C`        | **Beton Brut Marigold** | Orange `#EE560B`  |
| **Beton Brut Geranium**  | Red `#D94B3F`          | **Beton Brut Poppy**    | Scarlet `#E11E0B` |
| **Beton Brut Moss**      | Yellow-green `#99CD63` | **Beton Brut Lichen**   | Green `#07AB4E`   |
| **Beton Brut Lavender**  | Violet `#8B6BF0`       | **Beton Brut Buddleia** | Purple `#B536E3`  |
| **Beton Brut Hibiscus**  | Magenta `#E729B7`      | **Beton Brut Tulip**    | Fuchsia `#F218D0` |

## Install

Requires VS Code 1.80 or later. Run **Extensions: Install from VSIX…** and choose `beton-brut.vsix`, then pick a theme with **Preferences: Color Theme**.

The language extension decides which tokens receive each colour, so results vary between languages. Function accents, literals, and comments can fall below 4.5:1 contrast. [VS Code Semantic Highlight Guide](https://code.visualstudio.com/api/language-extensions/semantic-highlight-guide)

Each theme ships one editor-independent palette in `tokens/`. Licensed under BSD-3-Clause.

## References

- D'Zmura, M. (1991). Color in visual search. _Vision Research_, 31(6), 951–966. https://doi.org/10.1016/0042-6989(91)90203-H
