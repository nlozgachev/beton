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

/**
 * TextMate rules, role-mapped. Every rule carries a fontStyle so the theme
 * never inherits a bold/italic from a grammar or from another theme: emphasis
 * (markdown bold, italic, strikethrough) is re-stated here rather than reset
 * globally, because a global `fontStyle: ""` would also flatten it.
 */
const TEXTMATE_RULES: ReadonlyArray<{
	name?: string;
	scope: readonly string[];
	role: string;
	fontStyle?: string;
}> = [
	{ scope: [], role: "base_fg", fontStyle: "" },
	{ name: "Comments", scope: ["comment", "punctuation.definition.comment"], role: "comment", fontStyle: "" },
	{
		name: "Punctuation and symbolic operators",
		scope: ["punctuation", "keyword.operator", "keyword.symbol", "meta.brace"],
		role: "punct",
		fontStyle: "",
	},
	{ name: "Reserved words", scope: ["keyword", "storage"], role: "kw", fontStyle: "" },
	{
		name: "Embedded expressions and attributes",
		scope: ["meta.embedded", "storage.modifier.attribute.swift"],
		role: "base_fg",
		fontStyle: "",
	},
	{
		name: "Function names",
		scope: ["entity.name.function", "support.function", "variable.function"],
		role: "fn",
		fontStyle: "",
	},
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
		fontStyle: "",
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
		fontStyle: "",
	},
	{
		name: "Property keys and attributes",
		scope: ["support.type.property-name", "entity.other.attribute-name", "meta.object-literal.key"],
		role: "kw",
		fontStyle: "",
	},
	{
		name: "Member access",
		scope: ["variable.other.property", "variable.other.object.property"],
		role: "base_fg",
		fontStyle: "",
	},
	{
		name: "Tag names",
		scope: ["entity.name.tag"],
		role: "kw",
		fontStyle: "",
	},
	{
		name: "Markdown headings",
		scope: ["markup.heading", "punctuation.definition.heading"],
		role: "type_fg",
		fontStyle: "bold",
	},
	{
		name: "Markdown emphasis",
		scope: ["markup.italic"],
		role: "base_fg",
		fontStyle: "italic",
	},
	{
		name: "Markdown strong",
		scope: ["markup.bold"],
		role: "base_fg",
		fontStyle: "bold",
	},
	{
		name: "Markdown strikethrough",
		scope: ["markup.strikethrough"],
		role: "base_fg",
		fontStyle: "strikethrough",
	},
	{
		name: "Markdown inline code",
		scope: ["markup.inline.raw", "markup.raw.inline"],
		role: "literal",
		fontStyle: "",
	},
	{
		name: "Markdown links",
		scope: ["markup.underline.link", "string.other.link"],
		role: "literal",
		fontStyle: "underline",
	},
	{
		name: "Diff inserted",
		scope: ["markup.inserted.diff", "meta.diff.header.to-file"],
		role: "git_added",
		fontStyle: "",
	},
	{
		name: "Diff deleted",
		scope: ["markup.deleted.diff", "meta.diff.header.from-file"],
		role: "git_deleted",
		fontStyle: "",
	},
	{
		name: "Diff header",
		scope: ["meta.diff.range", "meta.diff.header"],
		role: "punct",
		fontStyle: "",
	},
	{
		name: "Invalid",
		scope: ["invalid", "invalid.illegal"],
		role: "error_fg",
		fontStyle: "",
	},
	{
		name: "Deprecated",
		scope: ["invalid.deprecated"],
		role: "comment",
		fontStyle: "strikethrough",
	},
	{
		name: "Regular expressions",
		scope: ["string.regexp", "string.regexp punctuation", "string.regexp keyword", "string.regexp keyword.operator"],
		role: "base_fg",
		fontStyle: "",
	},
];

export function tokenColors(ir: ThemeIR): unknown[] {
	return TEXTMATE_RULES.map(({ name, scope, role, fontStyle }) => {
		const settings = { foreground: ir.tokens[role]!.hex, ...(fontStyle === undefined ? {} : { fontStyle }) };
		return scope.length === 0 ? { settings } : { name, scope, settings };
	});
}

/** Semantic token layer: class -> role. TextMate is the fallback, not the model. */
export function semanticTokenColors(ir: ThemeIR): Record<string, unknown> {
	const t = (role: string) => ir.tokens[role]!.hex;
	return {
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
		namespace: t("type_fg"),
		enumMember: t("literal"),
		number: t("literal"),
		string: t("literal"),
		regexp: t("base_fg"),
		// Read-only bindings are the same colour as variables: this theme
		// distinguishes by role, not by mutability.
		"variable.readonly": t("base_fg"),
		"property.readonly": t("base_fg"),
		// Standard-library names stay in the field: the accent belongs to
		// what the code declares, not what it imports.
		"variable.defaultLibrary": t("base_fg"),
		"type.defaultLibrary": t("type_fg"),
		label: t("kw"),
		macro: t("fn"),
		decorator: t("fn"),
		event: t("base_fg"),
		modifier: t("kw"),
		selfKeyword: t("kw"),
		deprecated: { foreground: t("comment"), strikethrough: true },
		// Declarations are the definition site of a role: same colour, so a
		// symbol does not change hue when you jump to where it is defined.
		"variable.declaration": t("base_fg"),
		"function.declaration": t("fn"),
		"type.declaration": t("type_fg"),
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
