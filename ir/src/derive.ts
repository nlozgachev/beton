/**
 * ir/derive.ts — the derivation engine.
 *
 * Ported from the shipped tools/generate.py derivers (calibrated against the
 * frozen reference family), kept in their original LCh space: the ladder is
 * OKLCH-native, but the chrome tier derivations (active band, quiet steps,
 * ANSI) were hand-verified in LCh and re-solving them in a new space would
 * shift the shipped look for no design gain. Every derivation returns a
 * provenance string alongside the hex.
 */

import {
	blendOver,
	contrast,
	deltaE00,
	hexToLch,
	hexToOk,
	lchCmax,
	lchToHex,
	luminance,
	mixHex,
	withAlpha,
} from "@beton/kernel";
import type { Token, TokenSet } from "./types.ts";

export interface ManifestRoleSpec {
	derive:
		| "band"
		| "hover"
		| "ladder"
		| "field_band"
		| "tone"
		| "accent"
		| "lift"
		| "mix"
		| "ansi"
		| "ansi_bright"
		| "signal"
		| "hue_dark"
		| "wash";
	order?: string[];
	surfaces?: string[];
	ref?: string;
	surface?: string;
	floor?: number;
	ratio?: number;
	name?: string;
	/** ladder: "max" picks the rung with the most contrast headroom on the surfaces. */
	pick?: "first" | "max";
	/** signal: semantic hue (degrees) fitted to the floor on bg. */
	hue?: number;
	/** field_band: minimum ΔE00 from the field surface. */
	minDE?: number;
	/** wash: solve alpha of `ref` composited over `over`, keeping `fg` >= floor. */
	over?: string;
	fg?: string;
	min?: number;
	max?: number;
	/** wash: dark polarity uses this hue-dominant ref instead (HC lesson: bands signal by hue, not by lightening). */
	refDark?: string;
	darkL?: number;
	/** wash: additional text roles the composited band must keep above their floors. */
	keep?: Array<{ fg: string; floor: number }>;
}

/** Roles a derivation spec depends on (for the topological solver). */
export function roleRefs(spec: ManifestRoleSpec): string[] {
	switch (spec.derive) {
		case "band":
			return ["chrome"];
		case "hover":
			return [];
		case "ladder":
			return [...(spec.order ?? []), ...(spec.surfaces ?? [])];
		case "field_band":
			return [spec.ref!, spec.surface!, "bg"];
		case "tone":
			return [spec.ref!, spec.surface!];
		case "accent":
			return [spec.ref!, ...(spec.surfaces ?? [])];
		case "lift":
			return [spec.ref!, ...(spec.surfaces ?? [])];
		case "mix":
			return [spec.ref!];
		case "ansi":
		case "ansi_bright":
			return [];
		case "hue_dark":
			return ["bg"];
		case "signal":
			return ["bg", ...(spec.surfaces ?? [])];
		case "wash":
			return [
				spec.ref!,
				...(spec.refDark ? [spec.refDark] : []),
				spec.fg!,
				spec.over!,
				...(spec.keep ?? []).map((k) => k.fg),
			];
	}
}

// ------------------------------------------------------------ primitives

/** LCh fit with hue tolerance: nearest in-gamut color at (L*, ≤C*, hue±tol). */
function lchFit(L: number, C: number, hue: number, tol = 30): string | null {
	for (let dh = 0; dh < tol; dh++) {
		for (const h of dh === 0 ? [hue] : [hue - dh, hue + dh]) {
			const cmax = Math.min(C, lchCmax(L, h % 360));
			const hex = lchToHex(L, cmax, h % 360);
			if (hex) return hex;
		}
	}
	return null;
}

interface Polarity {
	polarity: "dark" | "light";
}

/**
 * Selected menu/list rows: a distinct band further from the surface (~1.8:1)
 * than sel (~1.2:1).
 *
 * Polarity-aware because the two chromes sit on opposite sides of the editor
 * bg: dark chrome is bgL+2.2, so a bgL+22 band clears it by ~20 L*. Light
 * hue chrome is bgL-20 — a bgL-22 band would land 2 L* from chrome and the
 * selection would be invisible (shipped light themes had exactly this bug).
 * Light rule: mirror the dark gap (~20 L* under chrome), floored at the
 * lightness where some ladder role still clears 4.5:1 on the band; when
 * those conflict, text wins. The hue families' chrome carries a CIELAB
 * floor (see the design language) so this gap stays achievable.
 */
function activeBg(pal: Polarity & { tokens: TokenSet }): string {
	const bg = pal.tokens["bg"]!.hex;
	const { L: bL, C: bC, H: bH } = hexToLch(bg);
	if (pal.polarity === "dark") {
		return lchFit(bL + 22, bC + 2.0, bH) ?? bg;
	}
	const chromeL = hexToLch(pal.tokens["chrome"]!.hex).L;
	let lmin = chromeL; // worst case: no candidate clears -> band stays near chrome
	for (const r of ["base", "literal", "kw", "type", "fn"]) {
		const tL = hexToLch(pal.tokens[r]!.hex).L;
		if (tL >= chromeL) continue; // not a dark-on-band candidate
		// contrast rises with band lightness above the text's own L*
		let lo = tL;
		let hi = 100;
		if (contrast(pal.tokens[r]!.hex, lchToHex(100, bC + 2.0, bH) ?? "#FFFFFF") < 4.5) continue;
		for (let i = 0; i < 30; i++) {
			const mid = (lo + hi) / 2;
			const hex = lchToHex(mid, bC + 2.0, bH);
			if (hex && contrast(pal.tokens[r]!.hex, hex) >= 4.5) hi = mid;
			else lo = mid;
		}
		if (hi < lmin) lmin = hi;
	}
	const L = Math.max(chromeL - 20, lmin + 0.2);
	return lchFit(Math.max(4, Math.min(96, L)), bC + 2.0, bH) ?? bg;
}

function hoverBg(pal: Polarity & { tokens: TokenSet }, active: string, line: string): string {
	void line;
	// Hover rows sit on the workbench chrome, so distinctness is measured
	// against chrome (light themes: line ≈ chrome+3, so midpoint(active, line)
	// collided with chrome — the picker-band bug's sibling). Midpoint of the
	// host surface and the selected band; pushed toward the band until it
	// clears a perceptible ΔE off chrome.
	const chrome = pal.tokens["chrome"]!.hex;
	const cL = hexToLch(chrome).L;
	const aL = hexToLch(active).L;
	const dir = aL < cL ? -1 : 1;
	let L = (cL + aL) / 2;
	const { C, H } = hexToLch(chrome);
	while (deltaE00(lchFit(L, C, H) ?? chrome, chrome) < 3.5 && Math.abs(L - aL) > 0.25) {
		L += 0.5 * dir;
	}
	return lchFit(L, C, H) ?? active;
}

/**
 * Semantic signal color (errors, warnings, hints): a fixed ANSI-style hue,
 * chroma, lightness fitted per theme to a contrast floor on the surface —
 * the ANSI solver applied to one hue.
 */
export function signalFit(
	pal: Polarity & { tokens: TokenSet },
	hue: number,
	floor: number,
	surfaces: string[],
): string {
	const bg = pal.tokens["bg"]!.hex;
	const bL = hexToLch(bg).L;
	const light = bL > 55;
	let L = bL;
	const step = light ? -1.0 : 1.0;
	let hex: string | null = null;
	for (let i = 0; i < 120; i++) {
		hex = lchFit(L, 40.0, hue);
		const candidate = hex;
		if (candidate && surfaces.every((s) => contrast(candidate, pal.tokens[s]!.hex) >= floor)) break;
		L += step;
		if (!(2 <= L && L <= 98)) break;
	}
	return hex ?? pal.tokens["fn"]!.hex;
}

/**
 * Translucent wash whose alpha is SOLVED, not declared: the largest alpha
 * (most visible wash) that keeps the text role above the floor on the
 * composited color. This is the pair-completeness rule extended to alpha —
 * a background that hosts text must ship with the text still readable.
 */
function solveWash(
	pal: Polarity & { tokens: TokenSet },
	refHex: string,
	overHex: string,
	fgHex: string,
	floor: number,
	minA: number,
	maxA: number,
	keep: Array<{ fg: string; floor: number }>,
): { hex: string; alpha: number } {
	const pass = (a: number) => {
		const eff = blendOver(withAlpha(refHex, a), overHex);
		if (contrast(fgHex, eff) < floor + 0.03) return false;
		for (const k of keep) {
			if (contrast(pal.tokens[k.fg]!.hex, eff) < k.floor) return false;
		}
		return true;
	};
	if (!pass(minA)) {
		// even the faintest wash breaks a constraint: alpha must go to ~0
		return { hex: refHex, alpha: Math.min(minA, 0.02) };
	}
	// constraints are not monotone in alpha on dark surfaces, so scan down
	// for the strongest band that keeps every declared text role readable
	for (let a = maxA; a >= minA; a -= 0.005) {
		if (pass(a)) return { hex: refHex, alpha: a };
	}
	return { hex: refHex, alpha: minA };
}

/**
 * A quiet step on ref's hue at `floor` contrast vs surface. Inactive labels,
 * line numbers, placeholders: visible without competing with active text.
 * The WCAG formula makes the target luminance analytic; a hair above the
 * floor so 8-bit quantisation still clears it.
 */
export function toneVs(surface: string, ref: string, floor = 3.0): string {
	const f = floor + 0.03;
	const sLum = luminance(surface);
	const refL = hexToLch(ref).L;
	const lightRef = refL > hexToLch(surface).L;
	let y = lightRef ? f * (sLum + 0.05) - 0.05 : (sLum + 0.05) / f - 0.05;
	if (!(0.0 < y && y < 1.0)) {
		y = lightRef ? (sLum + 0.05) / f - 0.05 : f * (sLum + 0.05) - 0.05;
	}
	y = Math.max(0.0, Math.min(1.0, y));
	const fy = y > 216 / 24389 ? Math.cbrt(y) : (841 / 108) * y + 4 / 29;
	const L = Math.max(0.5, Math.min(99.5, 116 * fy - 16));
	const { C, H } = hexToLch(ref);
	return lchFit(L, C, H) ?? ref;
}

/** ref unchanged while it clears `floor` everywhere; else ref's hue, L* solved. */
function accentVs(pal: Polarity & { tokens: TokenSet }, surfaces: string[], floor: number, ref: string): string {
	if (surfaces.every((s) => contrast(ref, pal.tokens[s]!.hex) >= floor)) {
		return ref;
	}
	const { C: fC, H: fH } = hexToLch(ref);
	const step = pal.polarity === "light" ? -1.0 : 1.0;
	let L = hexToLch(ref).L;
	for (let i = 0; i < 80; i++) {
		const hex = lchToHex(L, Math.min(fC, lchCmax(L, fH)), fH);
		if (hex && surfaces.every((s) => contrast(hex, pal.tokens[s]!.hex) >= floor)) {
			return hex;
		}
		L += step;
	}
	return pal.tokens["type"]!.hex;
}

/** Lift base-as-text one derived step when the mid-grey base is too quiet. */
function lift(pal: Polarity & { tokens: TokenSet }, ref: string, surfaces: string[], floor: number): string {
	if (surfaces.every((s) => contrast(ref, pal.tokens[s]!.hex) >= floor)) return ref;
	let out = toneVs(pal.tokens[surfaces[0]!]!.hex, ref, floor);
	for (const s of surfaces.slice(1)) {
		if (contrast(out, pal.tokens[s]!.hex) < floor) {
			out = toneVs(pal.tokens[s]!.hex, ref, floor);
		}
	}
	if (surfaces.some((s) => contrast(out, pal.tokens[s]!.hex) < floor)) {
		throw new Error("lift could not reach the floor on every surface");
	}
	return out;
}

// ------------------------------------------------------------------ ANSI

export const ANSI_HUES: Record<string, number> = {
	red: 25,
	green: 145,
	yellow: 85,
	blue: 255,
	magenta: 320,
	cyan: 190,
};
const ANSI_CHROMA = 40.0;
const ANSI_RANK: Record<string, number> = {
	red: 0,
	blue: 1,
	green: 2,
	magenta: 3,
	yellow: 4,
	cyan: 5,
};

function isMono(tokens: TokenSet): boolean {
	const { C: cFn } = hexToLch(tokens["fn"]!.hex);
	const { C: cType } = hexToLch(tokens["type"]!.hex);
	return cFn < 2 && cType < 2;
}

export function ansiSet(pal: Polarity & { tokens: TokenSet }, targetContrast: number): Record<string, string> {
	const bg = pal.tokens["bg"]!.hex;
	if (isMono(pal.tokens)) {
		// monochrome: a gray ladder, no hue. Every rung fitted to the target
		// contrast, spaced along the original prominence order so channels
		// stay distinguishable (git diffs, test runs still read).
		const s = luminance(bg);
		const light = hexToLch(bg).L > 55;
		const target = targetContrast + 0.05;
		let y = light ? (s + 0.05) / target - 0.05 : target * (s + 0.05) - 0.05;
		y = Math.max(0.0, Math.min(1.0, y));
		const fy = y > 216 / 24389 ? Math.cbrt(y) : (841 / 108) * y + 4 / 29;
		const Ledge = 116 * fy - 16;
		const out: Record<string, string> = {};
		for (const name of Object.keys(ANSI_HUES)) {
			const L = light ? Ledge - ANSI_RANK[name]! * 6 : Ledge + ANSI_RANK[name]! * 6;
			out[name] = lchFit(Math.max(2, Math.min(98, L)), 0, 0) ?? pal.tokens["fn"]!.hex;
		}
		return out;
	}
	const bL = hexToLch(bg).L;
	const light = bL > 55;
	const out: Record<string, string> = {};
	for (const [name, hue] of Object.entries(ANSI_HUES)) {
		let L = bL;
		const step = light ? -1.0 : 1.0;
		let hex: string | null = null;
		for (let i = 0; i < 120; i++) {
			hex = lchFit(L, ANSI_CHROMA, hue);
			if (hex && contrast(hex, bg) >= targetContrast) break;
			L += step;
			if (!(2 <= L && L <= 98)) break;
		}
		out[name] = hex ?? pal.tokens["fn"]!.hex;
	}
	return out;
}

// ------------------------------------------------------------- dispatcher

export interface DeriveContext extends Polarity {
	tokens: TokenSet;
}

/**
 * ANSI bright variants: the emphasis channel of the 16-colour palette. The
 * normal set is solved to one contrast target, which lands every hue on a
 * near-equal lightness; without a second rung `brightRed` ships identical to
 * `red` and TUIs (git, ls, prompt themes) lose their emphasis. Bright is the
 * same hue pushed 7 L* further from the surface, floored at the normal
 * target so it never becomes less readable than the colour it emphasises.
 */
function ansiBrightSet(pal: Polarity & { tokens: TokenSet }): Record<string, string> {
	const normal = ansiSet(pal, defaultAnsiContrast(pal.polarity));
	const bg = pal.tokens["bg"]!.hex;
	const bgL = hexToLch(bg).L;
	const dir = bgL > 55 ? -1 : 1;
	const floor = defaultAnsiContrast(pal.polarity);
	const out: Record<string, string> = {};
	for (const [name, hex] of Object.entries(normal)) {
		const { L, C, H } = hexToLch(hex);
		const candidate = lchFit(Math.max(2, Math.min(98, L + dir * 7)), C, H) ?? hex;
		out[name] = contrast(candidate, bg) >= floor && candidate !== hex ? candidate : hex;
	}
	return out;
}
type Derivation = ManifestRoleSpec["derive"];

/** One handler per derivation kind; the switch lives in DERIVERS, not in a body. */
type Deriver = (ctx: DeriveContext, spec: ManifestRoleSpec) => Token;

const DERIVERS: Record<Derivation, Deriver> = {
	band: (ctx) => ({ hex: activeBg(ctx), rule: "band: selected-row bg, ~1.8:1 off surface" }),

	hover: (ctx) => ({
		hex: hoverBg(ctx, ctx.tokens["active"]!.hex, ctx.tokens["line"]!.hex),
		rule: "hover: midway between active band and line",
	}),

	ladder: (ctx, spec) => {
		const floor = spec.floor ?? 4.5;
		const order = spec.order ?? [];
		const surfaces = spec.surfaces ?? [];
		const margin = (r: string) => Math.min(...surfaces.map((s) => contrast(ctx.tokens[r]!.hex, ctx.tokens[s]!.hex)));
		const hex =
			spec.pick === "max"
				? // the rung with the most headroom: text that must also survive
					// contrast-inverting bands wants every bit of margin
					order.toSorted((a, b) => margin(b) - margin(a))[0]!
				: (order.find((r) => surfaces.every((s) => contrast(ctx.tokens[r]!.hex, ctx.tokens[s]!.hex) >= floor)) ??
					order.at(-1)!);
		return {
			hex: ctx.tokens[hex]!.hex,
			rule: `ladder${spec.pick === "max" ? "-max" : ""}: ${spec.pick === "max" ? "highest-contrast" : "first"} of [${order.join(",")}] ${spec.pick === "max" ? "" : `clearing ${floor}:1 `}on [${surfaces.join(",")}] -> ${hex}`,
		};
	},

	field_band: (ctx, spec) => {
		// Text-selection band inside fields: must be clearly visible against
		// the field surface (ΔE >= minDE) while the field's own text stays
		// >= floor on it — searched in BOTH directions from the surface.
		// This is the "selection inverts colours" behaviour as a derivation
		// instead of a hope.
		const selHex = ctx.tokens[spec.surface!]!.hex;
		const fgHex = ctx.tokens[spec.ref!]!.hex;
		const floor = spec.floor ?? 4.5;
		const minDE = spec.minDE ?? 6;
		const sL = hexToOk(selHex).L * 100;
		const { C: bgC, H: bgH } = hexToLch(ctx.tokens["bg"]!.hex);
		const candidate = (l: number): { hex: string; de: number } => {
			const hex = lchFit(Math.max(4, Math.min(96, l)), bgC, bgH) ?? selHex;
			return { hex, de: deltaE00(hex, selHex) };
		};
		const feasible = (c: { hex: string; de: number }) => c.de >= minDE && contrast(fgHex, c.hex) >= floor;
		let band: { hex: string; de: number } | null = null;
		for (const dir of [-1, 1]) {
			for (let step = 2; step <= 60; step += 1) {
				const c = candidate(sL + dir * step);
				if (feasible(c)) {
					band = c;
					break;
				}
			}
			if (band) break;
		}
		return {
			hex: band ? band.hex : ctx.tokens["bg"]!.hex,
			rule: `field_band: ΔE>=${minDE} off ${spec.surface}, ${spec.ref} >=${floor}:1 on band${band ? "" : " (infeasible: bg fallback)"}`,
		};
	},

	tone: (ctx, spec) => ({
		hex: toneVs(ctx.tokens[spec.surface!]!.hex, ctx.tokens[spec.ref!]!.hex, spec.floor ?? 3.0),
		rule: `tone: ${spec.ref} hue, >=${spec.floor ?? 3.0}:1 on ${spec.surface}`,
	}),

	accent: (ctx, spec) => ({
		hex: accentVs(ctx, spec.surfaces ?? [], spec.floor ?? 3.0, ctx.tokens[spec.ref!]!.hex),
		rule: `accent: ${spec.ref} hue, >=${spec.floor ?? 3.0}:1 on [${(spec.surfaces ?? []).join(",")}]`,
	}),

	lift: (ctx, spec) => ({
		hex: lift(ctx, ctx.tokens[spec.ref!]!.hex, spec.surfaces ?? [], spec.floor ?? 3.0),
		rule: `lift: ${spec.ref} raised to >=${spec.floor ?? 3.0}:1 on [${(spec.surfaces ?? []).join(",")}]`,
	}),

	mix: (ctx, spec) => ({
		hex: mixHex(ctx.tokens[spec.ref!]!.hex, ctx.polarity === "light" ? "#000000" : "#FFFFFF", spec.ratio ?? 0.15),
		rule: `mix: ${spec.ref} toward ${ctx.polarity === "light" ? "black" : "white"} ${spec.ratio ?? 0.15}`,
	}),

	ansi: (ctx, spec) => ({
		hex: ansiMemo(ctx)[spec.name!] ?? ctx.tokens["fn"]!.hex,
		rule: `ansi: ${spec.name} hue ${ANSI_HUES[spec.name!]}°, >=${spec.floor ?? defaultAnsiContrast(ctx.polarity)}:1 on bg`,
	}),

	ansi_bright: (ctx, spec) => ({
		hex: ansiBrightMemo(ctx)[spec.name!] ?? ctx.tokens["fn"]!.hex,
		rule: `ansi_bright: ${spec.name} 7 L* further from bg than ansi_${spec.name}, >=${defaultAnsiContrast(ctx.polarity)}:1 on bg`,
	}),

	signal: (ctx, spec) => ({
		hex: signalFit(ctx, spec.hue!, spec.floor ?? 4.5, spec.surfaces ?? ["bg"]),
		rule: `signal: hue ${spec.hue}°, >=${spec.floor ?? 4.5}:1 on [${(spec.surfaces ?? ["bg"]).join(",")}]`,
	}),

	// dark, saturated hue ref for diff/coverage bands: the band reads as
	// green/red through hue at near-surface luminance, so lightening
	// the surface never crushes the fainter ladder rungs
	hue_dark: (ctx, spec) => ({
		hex: lchFit(spec.darkL ?? 30, 30, spec.hue!) ?? ctx.tokens["bg"]!.hex,
		rule: `hue_dark: hue ${spec.hue}° at L*${spec.darkL ?? 30}, C 30`,
	}),

	wash: (ctx, spec) => {
		const mono = isMono(ctx.tokens);
		const ref =
			ctx.polarity === "dark" && !mono && spec.refDark ? ctx.tokens[spec.refDark]!.hex : ctx.tokens[spec.ref!]!.hex;
		const { hex, alpha } = solveWash(
			ctx,
			ref,
			ctx.tokens[spec.over!]!.hex,
			ctx.tokens[spec.fg!]!.hex,
			spec.floor ?? 4.5,
			spec.min ?? 0.02,
			spec.max ?? 0.6,
			spec.keep ?? [],
		);
		const kept =
			(spec.keep ?? []).length > 0
				? ` + ladder keeps [${(spec.keep ?? []).map((k) => `${k.fg}@${k.floor}`).join(", ")}]`
				: "";
		return {
			hex,
			alpha,
			rule: `wash: ${spec.refDark && ctx.polarity === "dark" && !mono ? spec.refDark : spec.ref!} over ${spec.over}, alpha ${(alpha * 100).toFixed(0)}% (keeps ${spec.fg} >= ${spec.floor ?? 4.5}${kept})`,
		};
	},
};

export function deriveRole(ctx: DeriveContext, spec: ManifestRoleSpec): Token {
	return DERIVERS[spec.derive](ctx, spec);
}

function defaultAnsiContrast(polarity: "dark" | "light"): number {
	return polarity === "light" ? 4.5 : 7.0;
}

const ANSI_MEMO = new WeakMap<DeriveContext, Record<string, string>>();
const ANSI_BRIGHT_MEMO = new WeakMap<DeriveContext, Record<string, string>>();

function ansiMemo(ctx: DeriveContext): Record<string, string> {
	const hit = ANSI_MEMO.get(ctx);
	if (hit) return hit;
	const set = ansiSet(ctx, defaultAnsiContrast(ctx.polarity));
	ANSI_MEMO.set(ctx, set);
	return set;
}

function ansiBrightMemo(ctx: DeriveContext): Record<string, string> {
	const hit = ANSI_BRIGHT_MEMO.get(ctx);
	if (hit) return hit;
	const set = ansiBrightSet(ctx);
	ANSI_BRIGHT_MEMO.set(ctx, set);
	return set;
}

export function deriveAnsi(ctx: DeriveContext, targetContrast: number): TokenSet {
	const set = ansiSet(ctx, targetContrast);
	const out: TokenSet = {};
	for (const [name, hex] of Object.entries(set)) {
		out[`ansi_${name}`] = {
			hex,
			rule: `ansi: ${name} hue ${ANSI_HUES[name]}°, >=${targetContrast}:1 on bg`,
		};
	}
	return out;
}
