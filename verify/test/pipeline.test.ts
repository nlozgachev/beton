/**
 * Property tests: the solver's contract.
 *
 * 1. No anchor combination crashes or escapes with a silent omission:
 *    every manifest-derived role resolves, every token carries provenance.
 * 2. Determinism: the same design resolves byte-identically twice.
 * 3. Gate errors, when they occur, are reported — never suppressed.
 * 4. A fixed grid of reasonable anchors passes the full manifest verifier.
 */

import { describe, expect, it } from "vitest";
import { GATES, loadPackageDesign } from "@beton/design";
import { deltaE00, deutan, luminance, okToHex, okCmax, protan } from "@beton/kernel";
import { resolvePackage, resolveTheme, type ThemeIR } from "@beton/ir";
import {
	assembleTheme,
	emitColors,
	loadAllowedKeys,
	loadDeprecatedKeys,
	loadTransparentKeys,
	loadKeyManifest,
	loadNullDefaultAllowlist,
	loadNullDefaultKeys,
	semanticTokenColors,
	tokenDoc,
	validateTheme,
	verifyColors,
} from "@beton/target-vsc";
import { loadTerminalManifest, emitTerminal, verifyTerminal } from "@beton/target-terminal";
import { type ThemeDesign } from "@beton/design";

const manifest = loadKeyManifest();
const termManifest = loadTerminalManifest();

// seeded PRNG so failures reproduce
function mulberry32(seed: number): () => number {
	let a = seed;
	return () => {
		a |= 0;
		a = (a + 0x6d2b79f5) | 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

function randomAnchorPair(rand: () => number, polarity: "dark" | "light") {
	const hue = rand() * 360;
	const bgL = polarity === "dark" ? 10 + rand() * 15 : 85 + rand() * 12;
	const bgC = 0.008 + rand() * 0.025;
	const bg = okToHex(bgL / 100, Math.min(bgC, okCmax(bgL / 100, hue)), hue);
	const fnHue = rand() * 360;
	// shipped fn anchors: dark ~L57-100, light ~L52-68 — keep the fuzz in the
	// range the design actually uses, otherwise gates legitimately fail
	const fnL = polarity === "dark" ? 0.6 + rand() * 0.35 : 0.5 + rand() * 0.18;
	const fnC = 0.05 + rand() * 0.15;
	const fn = okToHex(fnL, Math.min(fnC, okCmax(fnL, fnHue)), fnHue);
	return { bg, fn };
}

/** 60 fuzz anchors, alternating polarity, with the shipped family's shape. */
function fuzzThemes(count: number): ThemeDesign[] {
	const rand = mulberry32(0xb007e5);
	const themes: ThemeDesign[] = [];
	for (let i = 0; i < count; i++) {
		const polarity: "dark" | "light" = i % 2 === 0 ? "dark" : "light";
		themes.push({
			id: `fuzz-${i}`,
			label: `Fuzz ${i}`,
			polarity,
			anchors: randomAnchorPair(rand, polarity),
		});
	}
	return themes;
}

/** A 24-hue x 2-polarity grid of reasonable anchors. */
function gridThemes(): ThemeDesign[] {
	const themes: ThemeDesign[] = [];
	for (let step = 0; step < 24; step++) {
		for (const polarity of ["dark", "light"] as const) {
			const hue = step * 15;
			const bgL = polarity === "dark" ? 16 : 92;
			const bg = okToHex(bgL / 100, 0.02, hue);
			const fnHue = (hue + 140) % 360;
			const fnL = polarity === "dark" ? 0.78 : 0.62;
			const fn = okToHex(fnL, Math.min(0.12, okCmax(fnL, fnHue)), fnHue);
			themes.push({ id: `grid-${step}-${polarity}`, label: `Grid ${step} ${polarity}`, polarity, anchors: { bg, fn } });
		}
	}
	return themes;
}

/** Provenance is total and emission covers the manifest. */
function assertResolved(ir: ThemeIR): void {
	for (const [name, token] of Object.entries(ir.tokens)) {
		expect(token.rule.length, `${ir.id}.${name} provenance`).toBeGreaterThan(0);
	}
	expect(Object.keys(emitColors(ir, manifest)).length).toBeGreaterThan(140);
}

/** Function accent vs the surrounding syntax survives CVD. */
function assertSeparation(ir: ThemeIR): void {
	const syntax = semanticTokenColors(ir);
	const fn = syntax["function"] as string;
	for (const role of ["variable", "property", "parameter"] as const) {
		const foreground = syntax[role] as string;
		const pair = `${ir.id}: function/${role}`;
		expect(deltaE00(fn, foreground), pair).toBeGreaterThanOrEqual(GATES.neighbourBar);
		const simulated = Math.min(deltaE00(deutan(fn), deutan(foreground)), deltaE00(protan(fn), protan(foreground)));
		expect(simulated, `${pair} after colour-vision simulation`).toBeGreaterThanOrEqual(GATES.cvBar);
		// amber-on-green and moss-on-brown accents carry the separation by
		// lightness, so the accent must stay the brighter rung there
		if (ir.id === "pine" || ir.id === "walnut") {
			expect(luminance(fn), pair).toBeGreaterThan(luminance(foreground));
		}
	}
}

describe("solver properties", () => {
	it("fuzz: 60 random anchor pairs resolve, prove provenance, stay deterministic", () => {
		const design = loadPackageDesign("beton");
		const family = { ...design.families[0]!, themes: [] };
		const themes = fuzzThemes(60);
		for (const theme of themes) {
			const { ir } = resolveTheme(family, theme, manifest);
			assertResolved(ir);
			const again = resolveTheme(family, theme, manifest).ir;
			expect(JSON.stringify(again.tokens)).toBe(JSON.stringify(ir.tokens));
		}
		expect(themes).toHaveLength(60);
	});

	it("fixed grid: 24 hues x 2 polarities pass the full manifest verifier", () => {
		const design = loadPackageDesign("beton");
		const family = { ...design.families[0]!, themes: [] };
		for (const theme of gridThemes()) {
			const { ir } = resolveTheme(family, theme, manifest);
			const colors = emitColors(ir, manifest);
			const problems = verifyColors(ir, manifest, colors);
			expect(problems, `${ir.id}: ${problems.join("; ")}`).toEqual([]);
			const termProblems = verifyTerminal(ir, termManifest, emitTerminal(ir, termManifest));
			expect(termProblems, `${ir.id} terminal: ${termProblems.join("; ")}`).toEqual([]);
		}
	});

	it("shipped designs pass all gates with only documented warnings", () => {
		for (const pkgName of ["beton", "beton-brut"]) {
			const { themes, issues } = resolvePackage(loadPackageDesign(pkgName), manifest);
			expect(themes.length).toBeGreaterThan(0);
			const errors = issues.filter((i) => i.severity === "error");
			expect(errors, errors.map((e) => e.detail).join("; ")).toEqual([]);
			for (const ir of themes) {
				const colors = emitColors(ir, manifest);
				expect(verifyColors(ir, manifest, colors)).toEqual([]);
				assertSeparation(ir);
				expect(tokenDoc(ir)["interface"]).toMatchObject({
					cursor: colors["editorCursor.foreground"],
					focus: colors["focusBorder"],
				});
			}
		}
	});

	it("declares only ids VS Code actually registers", () => {
		// An unregistered id is a guessed one (suffix, sibling analogy, or a key
		// an earlier sweep found absent). VS Code logs "Property ... is not
		// allowed" and silently ignores the colour.
		const allowed = loadAllowedKeys();
		const declared = Object.keys(manifest.keys).filter((key) => !key.startsWith("_"));
		const unknown = declared.filter((key) => !allowed.has(key));
		expect(unknown, `not registered upstream: ${unknown.join(", ")}`).toEqual([]);
	});

	it("never emits a deprecated id", () => {
		// Deprecated ids log "This color is no longer used"; every one has a live
		// replacement that is already themed.
		const deprecated = loadDeprecatedKeys();
		const dead = Object.keys(manifest.keys).filter((key) => deprecated.has(key));
		expect(dead, `deprecated ids assigned: ${dead.join(", ")}`).toEqual([]);
	});

	it("emits an alpha channel on every needsTransparency key", () => {
		// VS Code's schema rejects an opaque value on these ids with
		// "This color must be transparent or it will obscure content": they are
		// drawn over code or over another surface.
		const transparentKeys = loadTransparentKeys();
		const alphaPattern = /^#[\da-f]{6}(?![fF]{2})[\da-fA-F]{2}$/iu;
		const offenders: string[] = [];
		for (const pkgName of ["beton", "beton-brut"]) {
			for (const ir of resolvePackage(loadPackageDesign(pkgName), manifest).themes) {
				const colors = emitColors(ir, manifest);
				for (const key of transparentKeys) {
					const value = colors[key];
					if (value !== undefined && !alphaPattern.test(value)) {
						offenders.push(`${ir.id}.${key}=${value}`);
					}
				}
			}
		}
		expect(offenders, `opaque on transparency-required keys: ${offenders.join(", ")}`).toEqual([]);
	});

	it("never adds a decorative border by assigning a null-default key", () => {
		// A null upstream default means VS Code draws nothing: assigning the key
		// creates the element. The design signals with background bands and the
		// activeBorderTop stripe, so a Border/Outline id may only be assigned
		// when it is a deliberate pre-existing signal (see the allowlist).
		const nullDefaults = loadNullDefaultKeys();
		const allowlist = loadNullDefaultAllowlist();
		const offenders = Object.keys(manifest.keys).filter(
			(key) => !key.startsWith("_") && nullDefaults.has(key) && /(border|outline)$/iu.test(key) && !allowlist.has(key),
		);
		expect(offenders, `null-default borders assigned: ${offenders.join(", ")}`).toEqual([]);
	});

	it("leaves opacity-multiplier keys to VS Code", () => {
		// These are not colours: the alpha channel is a multiplier applied to
		// everything the widget draws. Theming minimap.foregroundOpacity to a
		// low-alpha value makes the whole minimap disappear.
		expect(manifest.keys["minimap.foregroundOpacity"]).toBeUndefined();
	});

	it("preserves transparent colours and rejects malformed hex", () => {
		const design = loadPackageDesign("beton");
		const ir = resolvePackage(design, manifest).themes[0]!;
		const colors = emitColors(ir, {
			...manifest,
			keys: {
				"editor.background": { value: "bg", alpha: 0 },
				"editor.foreground": { literal: "#ZZZZZZ" },
			},
		});
		expect(colors["editor.background"]).toBe(`${ir.tokens["bg"]!.hex}00`);
		const theme = assembleTheme(ir, colors, ir.label);
		expect(validateTheme(ir, theme)).toEqual([`${ir.id}: colors[editor.foreground] = "#ZZZZZZ"`]);
	});
});
