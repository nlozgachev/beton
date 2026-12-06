/**
 * ir/core.ts — design -> the 9 core roles.
 *
 * Hue families: anchors (bg, fn) plus the relational ladder from the design
 * language, solved in OKLCH. Mono families: the hand-verified ramp passes
 * through as anchors — the design decided those rungs; the solver must not
 * "improve" them.
 */

import { GATES, ladderFor, type CoreRole, type FamilyDesign, type ThemeDesign } from "@beton/design";
import { contrast, deltaE00, deutan, hexToLch, hexToOk, okLerpLightness, okToHex, protan } from "@beton/kernel";
import type { GateIssue, TokenSet } from "./types.ts";

const CORE_ROLES: CoreRole[] = [
	"bg",
	"chrome",
	"line",
	"sel",
	"comment",
	"kw",
	"punct",
	"type",
	"literal",
	"base",
	"fn",
];

/** Shortest signed hue distance from a to b, degrees. */
function hueDelta(a: number, b: number): number {
	return ((b - a + 540) % 360) - 180;
}

interface HueBasis {
	theme: ThemeDesign;
	bg: string;
	fn: string;
	bgOk: { L: number; C: number; H: number };
	fnOk: { L: number; C: number; H: number };
	bgL: number;
	bgC: number;
}

/** Surfaces first: the text ladder is gated against these. */
function resolveHueSurfaces(basis: HueBasis): { tokens: TokenSet; surfaceHexes: string[] } {
	const { theme, bg, bgOk, bgL, bgC } = basis;
	const step = ladderFor(theme.polarity);
	const tokens: TokenSet = {};
	const surfaceHexes: string[] = [];

	// Design rule: the idea is the objective, the metrics are constraints —
	// the ladder L* is the design position; when the position misses its
	// legibility floor, L is nudged the minimum distance that clears it.
	// Light chrome additionally carries a CIELAB floor: the selected-row band
	// is solved darkward until ladder text clears 4.5:1 (lands ~L*61), so
	// chrome must stay >= L*70 or the band loses its clearance (the light
	// picker-selection bug).
	for (const role of ["chrome", "line", "sel"] as const) {
		const spec = step[role];
		let L = clampL(typeof spec.L === "function" ? spec.L(bgL) : spec.L);
		if (role === "chrome" && theme.polarity === "light") {
			L = Math.max(L, okLForCielabL(70, Math.max(bgC * spec.C, spec.Cfloor) / 100, bgOk.H));
		}
		const C = Math.max(bgC * spec.C, spec.Cfloor);
		if (role === "line") {
			// the current-line band must be perceptible: nudge away from bg
			// until it clears ΔE00 3 (JND is ~2.3), still far below sel
			while (deltaE00(okToHex(L / 100, C / 100, bgOk.H), bg) < 3.0 && L > 2 && L < 98) {
				L += theme.polarity === "dark" ? 0.5 : -0.5;
			}
		}
		if (role === "sel" && theme.polarity === "light") {
			// near-white surfaces cannot host a lighter selection band
			// (cotton bgL 96.5 -> sel clamps at 99, ΔE ~3): flip to a band
			// 8 CIELAB L* BELOW the surface so the selection stays visible
			// (ΔE00 compression at high L* eats anything smaller)
			const selDE = deltaE00(okToHex(L / 100, C / 100, bgOk.H), bg);
			L = selDE < 4.0 ? okLForCielabL(hexToLch(bg).L - 8, C / 100, bgOk.H) : L;
		}
		tokens[role] = {
			hex: okToHex(L / 100, C / 100, bgOk.H),
			rule: `ladder: ${role} (OKLCH L${L.toFixed(1)}${role === "chrome" && theme.polarity === "light" ? ", >= CIELAB 70 for band clearance" : ""}${role === "line" ? ", ΔE00 >= 3 vs bg" : ""}${role === "sel" && theme.polarity === "light" ? ", visible vs bg (flips darker on near-white surfaces)" : ""}, C max(bg x${spec.C}, ${spec.Cfloor}), hue ground)`,
		};
		surfaceHexes.push(tokens[role]!.hex);
	}
	return { tokens, surfaceHexes };
}

function resolveHueLadder(basis: HueBasis, surfaceHexes: string[], tokens: TokenSet): void {
	const { theme, bgOk, fnOk, bgL, bgC } = basis;
	const knobs = theme.knobs ?? {};
	const typePull = knobs.typeHuePull ?? 0;
	const literalPull = knobs.literalHuePull ?? 0;
	const step = ladderFor(theme.polarity);
	for (const role of ["comment", "kw", "type", "literal", "base"] as const) {
		const spec = step[role];
		const ladderLightness = typeof spec.L === "function" ? spec.L(bgL) : spec.L;
		const target = clampL(role === "base" ? (knobs.baseLightness ?? ladderLightness) : ladderLightness);
		const C = Math.max(bgC * spec.C, spec.Cfloor) / 100;
		const pull = role === "type" ? typePull : role === "literal" ? literalPull : 0;
		const H = bgOk.H + hueDelta(bgOk.H, fnOk.H) * pull;
		const floor = GATES.ladderFloors[role]!;
		const L = enforceFloor(target, C, H, surfaceHexes, floor, theme.polarity);
		tokens[role] = {
			hex: okToHex(L / 100, C, H),
			rule: `ladder: ${role} (OKLCH L${L.toFixed(1)}${L === target ? "" : `, nudged from ${target.toFixed(1)} for floor ${floor}`}, C max(bg x${spec.C}, ${spec.Cfloor}), hue ${pull === 0 ? "ground" : `${Math.round(pull * 100)}% toward fn`})`,
		};
	}
}

function resolveHueCore(theme: ThemeDesign): TokenSet {
	const bg = theme.anchors.bg;
	const fn = theme.anchors.fn;
	if (!bg || !fn) throw new Error(`${theme.id}: hue families must anchor bg and fn`);
	const basis: HueBasis = {
		theme,
		bg,
		fn,
		bgOk: hexToOk(bg),
		fnOk: hexToOk(fn),
		bgL: hexToOk(bg).L * 100,
		bgC: hexToOk(bg).C * 100,
	};
	const { tokens, surfaceHexes } = resolveHueSurfaces(basis);
	tokens["bg"] = { hex: bg, rule: "anchor (user-approved)" };
	tokens["fn"] = { hex: fn, rule: "anchor (user-approved)" };
	resolveHueLadder(basis, surfaceHexes, tokens);
	// punctuation shares the keyword rung in the tonal design
	tokens["punct"] = { hex: tokens["kw"]!.hex, rule: "alias: kw" };
	return tokens;
}

function clampL(l: number): number {
	return Math.max(1, Math.min(99, l));
}

/** Smallest OKLCH L (0..100 scale) whose CIELAB L* reaches `target` at (C,H). */
function okLForCielabL(target: number, C: number, H: number): number {
	let lo = 0;
	let hi = 100;
	for (let i = 0; i < 30; i++) {
		const mid = (lo + hi) / 2;
		const hex = okToHex(mid / 100, C, H);
		if (hexToLch(hex).L >= target) hi = mid;
		else lo = mid;
	}
	return hi;
}

/**
 * Minimal L* nudge (away from the surface side) so min contrast across
 * surfaces clears `floor`. Returns the target when it already clears.
 */
function enforceFloor(
	targetL: number,
	C: number,
	H: number,
	surfaces: string[],
	floor: number,
	polarity: "dark" | "light",
): number {
	const worstAt = (l: number) => Math.min(...surfaces.map((s) => contrast(okToHex(l / 100, C, H), s)));
	if (worstAt(targetL) >= floor) return targetL;
	// dark themes: brighter text clears floors; light themes: darker
	const dir = polarity === "dark" ? 1 : -1;
	let lo = targetL;
	let hi = dir === 1 ? 100 : 0;
	if (worstAt(hi) < floor) return targetL; // unsolvable; report at target
	for (let i = 0; i < 30; i++) {
		const mid = (lo + hi) / 2;
		if (worstAt(mid) >= floor) hi = mid;
		else lo = mid;
	}
	return hi;
}

function resolveMonoCore(theme: ThemeDesign): TokenSet {
	const tokens: TokenSet = {};
	for (const role of CORE_ROLES) {
		const hex = theme.anchors[role];
		if (!hex) throw new Error(`${theme.id}: mono families must anchor ${role}`);
		tokens[role] = { hex, rule: "anchor (mono ramp)" };
	}
	// the current-line band must stay perceptible even in anchored ramps:
	// nudge the line anchor minimally in OKLCH lightness until it clears
	// ΔE00 3 vs bg (anchored at L*17 vs bg L*14 it was invisible)
	const line = hexToOk(tokens["line"]!.hex);
	const bg = hexToOk(tokens["bg"]!.hex);
	if (deltaE00(tokens["line"]!.hex, tokens["bg"]!.hex) < 3.0) {
		const dir = line.L >= bg.L ? 1 : -1;
		let L = line.L * 100;
		let hex = tokens["line"]!.hex;
		while (deltaE00(hex, tokens["bg"]!.hex) < 3.0 && L > 2 && L < 98) {
			L += dir * 0.5;
			hex = okToHex(L / 100, line.C, line.H);
		}
		tokens["line"] = {
			hex,
			rule: `anchor (mono ramp), nudged to ΔE00 >= 3 vs bg for band visibility`,
		};
	}
	// same for the selection band: near-white light ramps anchor sel within
	// ΔE ~3.5 of bg (invisible selection); flip to the feasible side
	if (deltaE00(tokens["sel"]!.hex, tokens["bg"]!.hex) < 4.0) {
		const sel = hexToOk(tokens["sel"]!.hex);
		const bgCielab = hexToLch(tokens["bg"]!.hex).L;
		const lightSide = okToHex(okLForCielabL(bgCielab + 8, sel.C, sel.H) / 100, sel.C, sel.H);
		const darkSide = okToHex(okLForCielabL(bgCielab - 8, sel.C, sel.H) / 100, sel.C, sel.H);
		const pick =
			deltaE00(tokens["sel"]!.hex, lightSide) >= 4.0 && deltaE00(lightSide, tokens["bg"]!.hex) >= 4.0
				? lightSide
				: darkSide;
		tokens["sel"] = {
			hex: pick,
			rule: "anchor (mono ramp), flipped to ΔE00 >= 4 vs bg for selection visibility",
		};
	}
	return tokens;
}

/**
 * Legibility floors over the resolved core. Per-role floors: the tonal ladder
 * is intentionally non-uniform (comment is designed faint). Anchor roles are
 * user-approved design decisions — a miss there is surfaced as a warning,
 * never re-solved.
 */
function legibilityGates(tokens: TokenSet, anchorRoles: ReadonlySet<string>): GateIssue[] {
	const issues: GateIssue[] = [];
	const surfaces = ["bg", "line", "sel"] as const;
	for (const role of ["comment", "kw", "punct", "type", "literal", "base", "fn"] as const) {
		const floor = GATES.ladderFloors[role]!;
		const worst = Math.min(...surfaces.map((s) => contrast(tokens[role]!.hex, tokens[s]!.hex)));
		if (worst < floor) {
			issues.push({
				severity: anchorRoles.has(role) ? "warning" : "error",
				gate: "legibility",
				detail: `${role} ${worst.toFixed(2)}:1 < ${floor} on ${surfaces.join("/")}`,
			});
		}
	}
	return issues;
}

/**
 * Accent-vs-field separation (ΔE00) and its CVD worst case — warnings: the
 * shipped set documents that some pairs sit below the aspirational bar.
 */
function separationGates(tokens: TokenSet): GateIssue[] {
	const issues: GateIssue[] = [];
	const accents = ["fn", "type", "literal"] as const;
	const field = ["kw", "punct", "comment"] as const;
	for (const a of accents) {
		for (const f of field) {
			const d = deltaE00(tokens[a]!.hex, tokens[f]!.hex);
			if (d < GATES.neighbourBar) {
				issues.push({
					severity: "warning",
					gate: "neighbour",
					detail: `${a}<->${f} ΔE00 ${d.toFixed(1)} < ${GATES.neighbourBar}`,
				});
			}
		}
	}
	for (let i = 0; i < accents.length; i++) {
		for (let j = i + 1; j < accents.length; j++) {
			const a = tokens[accents[i]!]!.hex;
			const b = tokens[accents[j]!]!.hex;
			const worst = Math.min(deltaE00(deutan(a), deutan(b)), deltaE00(protan(a), protan(b)));
			if (worst < GATES.cvBar) {
				issues.push({
					severity: "warning",
					gate: "cvd",
					detail: `${accents[i]}/${accents[j]} CVD ΔE00 ${worst.toFixed(1)} < ${GATES.cvBar}`,
				});
			}
		}
	}
	return issues;
}

/** Legibility + separation gates over the resolved core. */
export function checkCoreGates(tokens: TokenSet, anchorRoles: ReadonlySet<string>): GateIssue[] {
	return [...legibilityGates(tokens, anchorRoles), ...separationGates(tokens)];
}

export function resolveCore(
	family: FamilyDesign,
	theme: ThemeDesign,
): {
	tokens: TokenSet;
	issues: GateIssue[];
} {
	const tokens = family.mode === "hue" ? resolveHueCore(theme) : resolveMonoCore(theme);
	const anchorRoles = family.mode === "hue" ? new Set(Object.keys(theme.anchors)) : new Set(CORE_ROLES as string[]);
	const anchoredType = family.mode === "hue" ? theme.anchors.type : undefined;
	tokens["type_fg"] =
		anchoredType === undefined
			? { hex: tokens["type"]!.hex, rule: "alias: type" }
			: { hex: anchoredType, rule: "anchor (type foreground)" };
	const editorLightness = family.mode === "hue" ? theme.knobs?.editorTextLightness : undefined;
	const base = tokens["base"]!.hex;
	tokens["editor_base"] =
		editorLightness === undefined
			? { hex: base, rule: "alias: base" }
			: {
					hex: okLerpLightness(base, clampL(editorLightness) / 100),
					rule: "base hue and chroma at the editor text lightness target",
				};
	const issues = checkCoreGates({ ...tokens, type: tokens["type_fg"] }, anchorRoles);
	return { tokens, issues };
}
