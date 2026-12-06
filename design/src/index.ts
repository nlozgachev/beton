/**
 * design/index.ts — the design artifact and the design language.
 *
 * A token here is relational, never a hex: "comment sits at L* 37 on the
 * ground hue, chroma at the ground level, >= 4.5:1 on every surface it
 * touches". Hue families anchor the surface and function colours and can
 * specify a type foreground or ladder targets. Mono families supply a
 * verified ramp. The IR solver applies the ladder in OKLCH.
 */

import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

// ------------------------------------------------------------------ types

export type Polarity = "dark" | "light";

/** The 9 core roles. Surfaces sit under text; the ladder sits on them. */
export type CoreRole =
	| "bg"
	| "chrome"
	| "line"
	| "sel"
	| "comment"
	| "kw"
	| "punct"
	| "type"
	| "literal"
	| "base"
	| "fn";

/** One theme with its polarity and colour anchors. */
export interface ThemeDesign {
	/** Stable id, feeds theme file names, e.g. "pine". */
	id: string;
	/** VS Code theme label, e.g. "Beton Pine". */
	label: string;
	polarity: Polarity;
	/** Hue families anchor bg and fn. An optional type anchor sets syntax foreground. */
	anchors: Partial<Record<CoreRole, string>>;
	knobs?: {
		/** How far (0..1) each hue rotates from the ground toward the function hue. */
		typeHuePull?: number;
		literalHuePull?: number;
		/** Shared foreground lightness on the ladder's OKLCH 0..100 scale. */
		baseLightness?: number;
		/** Editor text lightness before contrast fitting, on the same scale. */
		editorTextLightness?: number;
	};
}

export interface FamilyDesign {
	id: string;
	/** "hue": ladder derived from bg hue. "mono": explicit hand-verified ramp. */
	mode: "hue" | "mono";
	themes: ThemeDesign[];
}

export interface PackageDesign {
	/** Extension directory name, e.g. "beton". */
	packageDir: string;
	displayName: string;
	families: FamilyDesign[];
}

// ---------------------------------------------------- the design language

/**
 * Ladder targets in OKLCH, per polarity. L is authored 0..100; C is a factor
 * of the ground (bg) chroma with a floor, because very quiet surfaces would
 * otherwise flatten the ladder into gray. "pull" hue rotates toward fn.
 *
 * Calibrated against the shipped hand-tuned families: light chrome is bgL-20
 * across all shipped themes; dark sel is bgL+9; the text ladder holds the
 * same L* targets everywhere.
 */
export const LADDER = {
	dark: {
		chrome: { L: (bgL: number) => bgL + 2.2, C: 1.0, Cfloor: 0, H: "ground" },
		line: { L: (bgL: number) => bgL + 2.2, C: 1.0, Cfloor: 0, H: "ground" },
		sel: { L: (bgL: number) => bgL + 9.0, C: 1.4, Cfloor: 0, H: "ground" },
		comment: { L: 37.0, C: 1.0, Cfloor: 1.8, H: "ground" },
		kw: { L: 54.0, C: 1.5, Cfloor: 2.8, H: "ground" },
		type: { L: 69.0, C: 2.3, Cfloor: 4.5, H: "pull" },
		literal: { L: 85.0, C: 2.6, Cfloor: 5.5, H: "pull" },
		base: { L: 96.0, C: 0.5, Cfloor: 1.0, H: "ground" },
	},
	light: {
		chrome: { L: (bgL: number) => bgL - 20.0, C: 1.1, Cfloor: 2.5, H: "ground" },
		line: { L: (bgL: number) => bgL - 3.4, C: 0.9, Cfloor: 1.5, H: "ground" },
		sel: { L: (bgL: number) => bgL + 5.0, C: 0.5, Cfloor: 1.0, H: "ground" },
		comment: { L: 79.0, C: 0.35, Cfloor: 1.6, H: "ground" },
		kw: { L: 59.0, C: 0.5, Cfloor: 2.2, H: "ground" },
		type: { L: 33.0, C: 2.3, Cfloor: 7.0, H: "ground" },
		literal: { L: 49.0, C: 1.2, Cfloor: 5.0, H: "pull" },
		base: { L: 30.0, C: 0.5, Cfloor: 2.0, H: "ground" },
	},
} as const;

export interface LadderStep {
	L: number | ((bgL: number) => number);
	C: number;
	Cfloor: number;
	H: "ground" | "pull";
}

export type PolarityLadder = Record<
	"chrome" | "line" | "sel" | "comment" | "kw" | "type" | "literal" | "base",
	LadderStep
>;

export function ladderFor(polarity: Polarity): PolarityLadder {
	return LADDER[polarity] as unknown as PolarityLadder;
}

/** Gates the IR solver enforces (measured in WCAG / ΔE00, not OKLCH). */
export const GATES = {
	/**
	 * Per-role legibility floors for the tonal ladder, contrast against every
	 * surface the role touches (bg/line/sel). The ladder is intentionally
	 * non-uniform — comment is designed faint. Calibrated on the frozen
	 * reference family (derive_theme.py FLOOR).
	 */
	ladderFloors: {
		comment: 1.42,
		kw: 2.02,
		punct: 2.02, // aliases kw in the tonal design; same floor
		type: 3.0,
		literal: 3.0,
		base: 3.0,
		fn: 2.5,
	},
	/** ΔE00 accent-vs-field separation bar (calibrated on the frozen family). */
	neighbourBar: 12.0,
	/** Worst-case (protan/deutan) ΔE00 accent-pair bar. */
	cvBar: 12.0,
} as const;

// ---------------------------------------------------------------- loading

const DESIGN_DIR = path.join(import.meta.dirname, "..", "data");

export function loadPackageDesign(packageDir: string): PackageDesign {
	const file = path.join(DESIGN_DIR, `${packageDir}.json`);
	return JSON.parse(readFileSync(file, "utf8")) as PackageDesign;
}

export function listPackageDesigns(): string[] {
	return readdirSync(DESIGN_DIR)
		.filter((f) => f.endsWith(".json"))
		.map((f) => f.replace(/\.json$/u, ""));
}
