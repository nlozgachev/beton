/**
 * targets/vscode/verify.ts — machine-checked compliance, ported from the
 * shipped tools/generate.py verify() (including the Sage Light rule: rule 3
 * exists because a shipped light theme once set a pale selected-row
 * background and never set its foreground — VS Code's default white text
 * rendered at 1.16:1).
 *
 * Each gate is a named function below and the exported verifier is the
 * ordered list of them: the numbered list stays readable while no single
 * function carries the whole rulebook.
 */

import { blendOver, contrast, deltaE00 } from "@beton/kernel";
import type { ThemeIR } from "@beton/ir";
import { expandKeys, type KeyManifest, type KeySpec } from "./manifest.ts";

const RGB = /^#[\da-f]{6}$/iu;
const RGB_OR_RGBA = /^#[\da-f]{6}(?:[\da-f]{2})?$/iu;

type Declared = Array<[string, KeySpec]>;
type Problems = string[];

/** 1. emission completeness, both directions. */
function emissionGate(declared: Declared, colors: Record<string, string>): Problems {
	const problems: Problems = [];
	for (const [key] of declared) {
		if (!(key in colors)) problems.push(`${key}: declared but not emitted`);
	}
	const declaredKeys = new Set(declared.map(([k]) => k));
	for (const key of Object.keys(colors)) {
		if (!declaredKeys.has(key)) problems.push(`${key}: emitted but not declared in the manifest`);
	}
	return problems;
}

/** 2. every foreground sits on an emitted background key, gate met. */
function foregroundGate(declared: Declared, colors: Record<string, string>, floors: KeyManifest["floors"]): Problems {
	const problems: Problems = [];
	for (const [key, spec] of declared) {
		if (!("fg" in spec)) continue;
		const bg = spec.bg;
		if (bg === undefined || !bg.includes(".")) {
			problems.push(`${key}: foreground without a background key`);
		} else if (bg in colors) {
			const f = contrast(colors[key]!, colors[bg]!);
			const floor = floors[spec.floor ?? "text"]!;
			if (f < floor) problems.push(`${key}: ${f.toFixed(2)}:1 on ${bg} < ${spec.floor ?? "text"}`);
		} else {
			problems.push(`${key}: sits on ${bg}, which is not emitted`);
		}
	}
	return problems;
}

/**
 * 3. background/foreground completeness — the Sage Light rule. A hostsText
 * annotation counts as pairing: it verifies the *editor's* own text through
 * the alpha blend, which is stronger than a name-matched foreground that VS
 * Code's naming never produces for editor washes (editor.findMatchForeground
 * does not exist upstream).
 */
function pairingGate(declared: Declared, manifest: KeyManifest): Problems {
	const problems: Problems = [];
	for (const [key, spec] of declared) {
		if (!key.toLowerCase().endsWith("background")) continue;
		if (spec.hostsText) continue;
		const idx = key.toLowerCase().lastIndexOf("background");
		const repl = key[idx] === key[idx]!.toUpperCase() ? "Foreground" : "foreground";
		const natural = key.slice(0, idx) + repl + key.slice(idx + "background".length);
		if (!(natural in manifest.keys) && !spec.standalone) {
			problems.push(`${key}: no '${natural}' in the manifest (mark standalone if this background hosts no text)`);
		}
	}
	return problems;
}

/** 4. value-row gates (borders, accents, markers). */
function valueGate(declared: Declared, colors: Record<string, string>, floors: KeyManifest["floors"]): Problems {
	const problems: Problems = [];
	for (const [key, spec] of declared) {
		if (!spec.check) continue;
		for (const vs of spec.check.vs) {
			if (!(vs in colors)) {
				problems.push(`${key}: checks against ${vs}, which is not emitted`);
				continue;
			}
			const f = contrast(colors[key]!, colors[vs]!);
			if (f < floors[spec.check.floor]!) {
				problems.push(`${key}: ${f.toFixed(2)}:1 vs ${vs} < ${spec.check.floor}`);
			}
		}
	}
	return problems;
}

/**
 * 5. band-distinctness: a selected row must read as a band on its host
 * surface, not as a 2 L* smudge (the light-theme picker bug the text floors
 * could not see).
 */
function distinctGate(declared: Declared, colors: Record<string, string>): Problems {
	const problems: Problems = [];
	for (const [key, spec] of declared) {
		if (!spec.distinct) continue;
		for (const vs of spec.distinct.vs) {
			if (!(vs in colors)) {
				problems.push(`${key}: distinct vs ${vs}, which is not emitted`);
				continue;
			}
			const de = deltaE00(colors[key]!, colors[vs]!);
			if (de < spec.distinct.minDE) {
				problems.push(`${key}: ΔE00 ${de.toFixed(1)} vs ${vs} < ${spec.distinct.minDE} (band indistinct)`);
			}
		}
	}
	return problems;
}

/**
 * 6. text-host gate for washes: the background composited over its host
 * surface must keep the declared text role above the floor (alpha is part of
 * the measured color, so a too-strong wash fails here).
 */
function hostGate(ir: ThemeIR, declared: Declared, colors: Record<string, string>): Problems {
	const problems: Problems = [];
	for (const [key, spec] of declared) {
		if (!spec.hostsText) continue;
		const over = colors[spec.hostsText.over];
		if (!over) {
			problems.push(`${key}: hostsText over ${spec.hostsText.over}, which is not emitted`);
			continue;
		}
		const fgToken = ir.tokens[spec.hostsText.fg];
		if (!fgToken) {
			problems.push(`${key}: hostsText fg role ${spec.hostsText.fg} not resolved`);
			continue;
		}
		const effective = blendOver(colors[key]!, over);
		const f = contrast(fgToken.hex, effective);
		if (f < spec.hostsText.floor) {
			problems.push(
				`${key}: ${spec.hostsText.fg} on composited ${effective} ${f.toFixed(2)}:1 < ${spec.hostsText.floor}`,
			);
		}
		for (const k of spec.hostsText.keep ?? []) {
			const kToken = ir.tokens[k.fg];
			if (!kToken) {
				problems.push(`${key}: hostsText keep role ${k.fg} not resolved`);
				continue;
			}
			const kf = contrast(kToken.hex, effective);
			if (kf < k.floor) {
				problems.push(`${key}: ${k.fg} on composited ${effective} ${kf.toFixed(2)}:1 < ${k.floor}`);
			}
		}
	}
	return problems;
}

export function verifyColors(ir: ThemeIR, manifest: KeyManifest, colors: Record<string, string>): string[] {
	const declared = expandKeys(manifest).filter(
		([, spec]) => (spec.polarity ?? "both") === "both" || (spec.polarity ?? "both") === ir.polarity,
	);
	return [
		...emissionGate(declared, colors),
		...foregroundGate(declared, colors, manifest.floors),
		...pairingGate(declared, manifest),
		...valueGate(declared, colors, manifest.floors),
		...distinctGate(declared, colors),
		...hostGate(ir, declared, colors),
	];
}

/** Format validation of the assembled theme file. */
export function validateTheme(ir: ThemeIR, theme: Record<string, unknown>): string[] {
	const problems: string[] = [];
	const colors = theme["colors"] as Record<string, string>;
	for (const [key, val] of Object.entries(colors)) {
		if (typeof val !== "string" || !RGB_OR_RGBA.test(val)) {
			problems.push(`${ir.id}: colors[${key}] = ${JSON.stringify(val)}`);
		}
	}
	for (const rule of theme["tokenColors"] as Array<{ settings: { foreground?: string }; name?: string }>) {
		const fg = rule.settings?.foreground;
		if (fg !== undefined && !RGB.test(fg)) {
			problems.push(`${ir.id}: tokenColors ${rule.name ?? "?"} = ${fg}`);
		}
	}
	const semantic = theme["semanticTokenColors"] as Record<string, unknown>;
	for (const [k, v] of Object.entries(semantic)) {
		const isStyle = v !== null && typeof v === "object" && !Array.isArray(v);
		const foreground = isStyle ? (v as { foreground?: unknown }).foreground : v;
		if (isStyle && foreground === undefined) continue;
		if (typeof foreground !== "string" || !RGB.test(foreground)) {
			problems.push(`${ir.id}: semantic[${k}] = ${JSON.stringify(v)}`);
		}
	}
	return problems;
}
