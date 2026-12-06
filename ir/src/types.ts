/**
 * ir/types.ts — the resolved model. Every color carries provenance: which
 * tier produced it and by what rule. Targets map their schema keys onto
 * token names here; "why is menu.background this color?" is a lookup.
 */

import type { Polarity } from "@beton/design";

export interface Token {
	hex: string;
	/** Provenance: e.g. "anchor (user-approved)" or "ladder: type (OKLCH L69, C x2.3, pull)" or "tone(base on chrome >=3.0)". */
	rule: string;
	/** Translucency 0..1; omitted for opaque tokens. Emitted as #RRGGBBAA. */
	alpha?: number;
}

export type TokenSet = Record<string, Token>;

export interface ThemeIR {
	id: string;
	label: string;
	polarity: Polarity;
	familyMode: "hue" | "mono";
	/** Core palette roles (bg..fn) plus every manifest-derived role. */
	tokens: TokenSet;
}

export interface GateIssue {
	severity: "error" | "warning";
	gate: string;
	detail: string;
}
