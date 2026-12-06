/**
 * targets/vscode/emit.ts — dumb projection: manifest + IR -> theme file.
 *
 * The emitter holds zero design logic. Everything it writes was decided in
 * the design language or the manifest; every emitted hex carries the token's
 * provenance. Deterministic ordering (the manifest's own order) makes
 * byte-identical re-emission a checkable invariant.
 */

import { withAlpha } from "@beton/kernel";
import type { ThemeIR } from "@beton/ir";
import { expandKeys, loadKeyManifest, type KeyManifest } from "./manifest.ts";

export function emitColors(ir: ThemeIR, manifest: KeyManifest): Record<string, string> {
	const colors: Record<string, string> = {};
	for (const [key, spec] of expandKeys(manifest)) {
		const want = spec.polarity ?? "both";
		if (want !== "both" && want !== ir.polarity) continue;
		const role = spec.fg ?? spec.value;
		if (role === undefined && spec.literal === undefined) {
			throw new Error(`manifest key ${key}: needs 'value', 'fg' or 'literal'`);
		}
		const token = role === undefined ? undefined : ir.tokens[role];
		const hex = spec.literal ?? token?.hex;
		if (hex === undefined) throw new Error(`manifest key ${key}: role ${role} not resolved`);
		const alpha = spec.literal === undefined ? (token?.alpha ?? spec.alpha) : spec.alpha;
		colors[key] = alpha === undefined ? hex : withAlpha(hex, alpha);
	}
	return colors;
}

/** TextMate rules, role-mapped (the shipped scope table). */
const TEXTMATE_RULES: ReadonlyArray<{ name?: string; scope: readonly string[]; role: string }> = [
	{ scope: [], role: "base_fg" },
	{ name: "Comments", scope: ["comment", "punctuation.definition.comment"], role: "comment" },
	{
		name: "Punctuation and symbolic operators",
		scope: ["punctuation", "keyword.operator", "keyword.symbol", "meta.brace"],
		role: "punct",
	},
	{ name: "Reserved words", scope: ["keyword", "storage"], role: "kw" },
	{
		name: "Embedded expressions and attributes",
		scope: ["meta.embedded", "storage.modifier.attribute.swift"],
		role: "base_fg",
	},
	{ name: "Function names", scope: ["entity.name.function", "support.function", "variable.function"], role: "fn" },
	{
		name: "Type names",
		scope: [
			"entity.name.type",
			"entity.name.class",
			"support.type",
			"support.class",
			"source.go storage.type",
			"storage.type.haskell",
		],
		role: "type_fg",
	},
	{
		name: "Literal values and interpolation delimiters",
		scope: [
			"constant.numeric",
			"constant.language",
			"string",
			"punctuation.definition.string",
			"punctuation.definition.template-expression",
			"string punctuation.section.embedded",
			"string keyword.format.specifier",
		],
		role: "literal",
	},
	{
		name: "Regular expressions",
		scope: ["string.regexp", "string.regexp punctuation", "string.regexp keyword", "string.regexp keyword.operator"],
		role: "base_fg",
	},
];

export function tokenColors(ir: ThemeIR): unknown[] {
	return TEXTMATE_RULES.map(({ name, scope, role }) => {
		const settings = { foreground: ir.tokens[role]!.hex, ...(scope.length === 0 ? { fontStyle: "" } : {}) };
		return scope.length === 0 ? { settings } : { name, scope, settings };
	});
}

/** Semantic token layer: class -> role. TextMate is the fallback, not the model. */
export function semanticTokenColors(ir: ThemeIR): Record<string, unknown> {
	const t = (role: string) => ir.tokens[role]!.hex;
	return {
		"*": { bold: false, italic: false },
		keyword: t("kw"),
		variable: t("base_fg"),
		property: t("base_fg"),
		parameter: t("base_fg"),
		operator: t("punct"),
		comment: t("comment"),
		function: t("fn"),
		method: t("fn"),
		type: t("type_fg"),
		class: t("type_fg"),
		enum: t("type_fg"),
		interface: t("type_fg"),
		struct: t("type_fg"),
		typeParameter: t("type_fg"),
		number: t("literal"),
		string: t("literal"),
		regexp: t("base_fg"),
	};
}

export function assembleTheme(
	ir: ThemeIR,
	colors: Record<string, string>,
	displayName: string,
): Record<string, unknown> {
	return {
		$schema: "vscode://schemas/color-theme",
		name: displayName,
		type: ir.polarity,
		colors,
		tokenColors: tokenColors(ir),
		semanticHighlighting: true,
		semanticTokenColors: semanticTokenColors(ir),
	};
}

/** The editor-independent role doc shipped as tokens/<id>.json. */
export function tokenDoc(ir: ThemeIR): Record<string, unknown> {
	const t = (role: string) => ir.tokens[role]!.hex;
	return {
		name: ir.label,
		polarity: ir.polarity,
		surface: { editor: t("bg"), workbench: t("chrome"), currentLine: t("line"), selection: t("sel") },
		text: { editor: t("base_fg"), workbench: t("base") },
		syntax: {
			function: t("fn"),
			type: t("type_fg"),
			literal: t("literal"),
			keyword: t("kw"),
			punctuation: t("punct"),
			comment: t("comment"),
		},
		interface: {
			cursor: t("cursor_accent"),
			focus: t("chrome_accent"),
			badgeBackground: t("type"),
			badgeForeground: t("bg"),
		},
	};
}

export function defaultManifest(): KeyManifest {
	return loadKeyManifest();
}
