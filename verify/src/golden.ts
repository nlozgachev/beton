/**
 * verify/golden.ts — rendering is the oracle.
 *
 * Every theme is rendered through Shiki with real VS Code TextMate grammars
 * (typescript / python / go). Two artifacts:
 *   - verify/golden/<id>.tokens.json — the resolved token->color map over the
 *     corpus, the CI-diffable golden (re-run and diff catches any drift in
 *     what a highlighter would actually paint).
 *   - preview/generated/ — PNG palette grids.
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createHighlighter, type Highlighter } from "shiki";
import sharp from "sharp";
import { assembleTheme, emitColors, loadKeyManifest } from "@beton/target-vsc";
import { REPO_ROOT, resolveAllPackages } from "./index.ts";

export const CORPUS = [
	{
		lang: "typescript",
		code: `// Rate limit middleware
const WINDOW_MS = 60_000;

export class RateLimiter {
  private hits = new Map<string, number>();

  allow(key: string, limit = 100): boolean {
    const now = Date.now();
    const count = this.hits.get(key) ?? 0;
    if (count >= limit) return false;
    this.hits.set(key, count + 1);
    return true;
  }
}`,
	},
	{
		lang: "python",
		code: `# Parse concrete batch records
import json
from dataclasses import dataclass

@dataclass
class Batch:
    grade: str
    slump: float  # mm

    def as_dict(self):
        return {"grade": self.grade, "slump": self.slump}

if __name__ == "__main__":
    batches = [Batch("C30/37", 180.5), Batch("C45/55", 160.0)]
    print(json.dumps([b.as_dict() for b in batches]))`,
	},
	{
		lang: "go",
		code: `package mix

// Proportion computes the cement ratio.
func Proportion(water, cement float64) float64 {
	if cement == 0 {
		return 0
	}
	return water / cement
}`,
	},
] as const;

const PREVIEW_CODE = `// Mix a small batch
function mix(water: number) {
  return measure(water, 2);
}`;

const BETON_PREVIEW_CODE = `export function hexToOk(
  hex: string,
): OkLch { /* … */ }`;

let highlighter: Highlighter | null = null;

async function getHighlighter(): Promise<Highlighter> {
	if (highlighter) return highlighter;
	highlighter = await createHighlighter({
		themes: [],
		langs: CORPUS.map((c) => c.lang),
	});
	return highlighter;
}

interface TokenSnapshot {
	theme: string;
	tokens: Array<{ lang: string; line: string; spans: Array<{ text: string; color: string }> }>;
}

async function snapshotTheme(themeJson: Record<string, unknown>, id: string): Promise<TokenSnapshot> {
	const hl = await getHighlighter();
	const themeName = `beton-golden-${id}`;
	await hl.loadTheme({ ...(themeJson as object), name: themeName } as never);
	const tokens: TokenSnapshot["tokens"] = [];
	for (const { lang, code } of CORPUS) {
		const result = hl.codeToTokens(code, { lang, theme: themeName });
		result.tokens.forEach((spans, i) => {
			tokens.push({
				lang,
				line: String(i + 1),
				spans: spans
					.filter((s) => s.content.trim() !== "")
					.map((s) => ({ text: s.content, color: (s.color ?? "#000000").toUpperCase() })),
			});
		});
	}
	return { theme: id, tokens };
}

function escapeMarkup(text: string): string {
	return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

const CARD_WIDTH = 344;
const CARD_HEIGHT = 150;
const GAP = 12;
const COLUMNS = 3;

function previewCard(hl: Highlighter, id: string, label: string, colors: Record<string, string>, code: string): string {
	const tokens = hl.codeToTokens(code, { lang: "typescript", theme: `beton-golden-${id}` }).tokens;
	const lines = tokens
		.map((line, i) => {
			const spans = line
				.map(({ content, color }) => {
					return `<tspan fill="${color ?? colors["editor.foreground"]}">${escapeMarkup(content)}</tspan>`;
				})
				.join("");
			return `<text x="16" y="${64 + i * 21}" xml:space="preserve">${spans}</text>`;
		})
		.join("");
	return `<rect width="${CARD_WIDTH}" height="${CARD_HEIGHT}" rx="8" fill="${colors["editor.background"]}"/>
		<path d="M8 0H336Q344 0 344 8V37H0V8Q0 0 8 0Z" fill="${colors["titleBar.activeBackground"]}"/>
		<rect y="36" width="${CARD_WIDTH}" height="1" fill="${colors["tab.activeBorderTop"]}"/>
		<text x="16" y="24" fill="${colors["titleBar.activeForeground"]}" font-family="sans-serif" font-size="16" font-weight="600">${escapeMarkup(label)}</text>
		<g font-family="monospace" font-size="16">${lines}</g>`;
}

async function writePreview(file: string, cards: string[]): Promise<void> {
	const width = COLUMNS * (CARD_WIDTH + GAP) - GAP;
	const height = Math.ceil(cards.length / COLUMNS) * (CARD_HEIGHT + GAP) - GAP;
	const positioned = cards
		.map((card, i) => {
			const x = (i % COLUMNS) * (CARD_WIDTH + GAP);
			const y = Math.floor(i / COLUMNS) * (CARD_HEIGHT + GAP);
			return `<g transform="translate(${x} ${y})">${card}</g>`;
		})
		.join("");
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${positioned}</svg>`;
	await sharp(Buffer.from(svg)).png().toFile(file);
}

export async function golden(): Promise<void> {
	const manifest = loadKeyManifest();
	const packages = resolveAllPackages();
	const goldenDir = path.join(REPO_ROOT, "verify", "golden");
	const previewDir = path.join(REPO_ROOT, "preview", "generated");
	mkdirSync(goldenDir, { recursive: true });
	mkdirSync(previewDir, { recursive: true });

	for (const { pkg, themes } of packages) {
		const cards: string[] = [];
		const previewCode = pkg.packageDir === "beton" ? BETON_PREVIEW_CODE : PREVIEW_CODE;
		for (const ir of themes) {
			const colors = emitColors(ir, manifest);
			const theme = assembleTheme(ir, colors, ir.label);
			const snap = await snapshotTheme(theme, ir.id);
			const hl = await getHighlighter();
			const snapOut = `${JSON.stringify(snap, null, "\t")}\n`;
			const prev = existsPrev(ir.id);
			writeFileSync(path.join(goldenDir, `${ir.id}.tokens.json`), snapOut);
			cards.push(previewCard(hl, ir.id, ir.label, colors, previewCode));
			if (prev && prev !== snapOut) {
				console.log(`  [golden-diff] ${ir.id}: rendered token map changed`);
			}
		}
		const image = `${pkg.packageDir}-preview.png`;
		await writePreview(path.join(previewDir, image), cards);
	}
}

function existsPrev(id: string): string | undefined {
	try {
		return readFileSync(path.join(REPO_ROOT, "verify", "golden", `${id}.tokens.json`), "utf8");
	} catch {
		return undefined;
	}
}
