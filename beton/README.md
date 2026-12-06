# Beton

Beton keeps most syntax in muted tones. Functions and methods take one accent hue, and type names take a higher-contrast tone: white on dark variants, black on light ones. Variables, properties, and parameters share a muted colour. Keywords and punctuation share another.

Most search research supports the idea that a target stands out when its surroundings are similar to each other and different from it (Duncan & Humphreys, 1989). Colour pop-out depends on the particular target and distractor colours, not on hue alone (D'Zmura, 1991).

![VS Code screenshots of oklch.ts in Beton Mahogany, Pine, and Linen](hero.png)

## Themes

| Theme              | Mode  | Editor surface                 | Function accent      | Type names |
| ------------------ | ----- | ------------------------------ | -------------------- | ---------- |
| **Beton Pine**     | Dark  | Near-black green `#08140E`     | Amber `#FFC46B`      | White      |
| **Beton Mahogany** | Dark  | Near-black red-brown `#150A08` | Red `#DC4242`        | White      |
| **Beton Walnut**   | Dark  | Near-black brown `#180E07`     | Moss green `#79A037` | White      |
| **Beton Sage**     | Light | Pale green `#E7EDC7`           | Violet `#6E26FF`     | Black      |
| **Beton Cotton**   | Light | Blush `#FFEFF0`                | Deep pink `#C00084`  | Black      |
| **Beton Linen**    | Light | Warm cream `#F5DFCB`           | Blue `#3C8BF0`       | Black      |

## Install

Requires VS Code 1.80 or later. Run **Extensions: Install from VSIX…** and choose `beton.vsix`, then pick a theme with **Preferences: Color Theme**.

The language extension decides which tokens receive each colour, so results vary between languages. Function accents and comments can fall below 4.5:1 contrast. [VS Code Semantic Highlight Guide](https://code.visualstudio.com/api/language-extensions/semantic-highlight-guide)

Each theme ships one editor-independent palette in `tokens/`. Licensed under BSD-3-Clause.

## References

- Duncan, J., & Humphreys, G. W. (1989). Visual search and stimulus similarity. _Psychological Review_, 96(3), 433–458. https://doi.org/10.1037/0033-295X.96.3.433
- D'Zmura, M. (1991). Color in visual search. _Vision Research_, 31(6), 951–966. https://doi.org/10.1016/0042-6989(91)90203-H
