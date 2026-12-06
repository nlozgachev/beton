/**
 * ir/resolve.ts — design + target role manifest -> full ThemeIR.
 *
 * Two stages: core roles from the design language (design/), then the
 * target's derived-role manifest resolved topologically (every derivation
 * declares the roles it depends on; unresolvable sets are an error, never a
 * silently missing token).
 */

import type { FamilyDesign, PackageDesign, ThemeDesign } from "@beton/design";
import { deriveRole, roleRefs, type DeriveContext, type ManifestRoleSpec } from "./derive.ts";
import { resolveCore } from "./core.ts";
import type { GateIssue, ThemeIR, Token, TokenSet } from "./types.ts";

export interface RoleManifest {
	roles: Record<string, ManifestRoleSpec>;
}

export function resolveTheme(
	family: FamilyDesign,
	theme: ThemeDesign,
	roleManifest: RoleManifest,
): { ir: ThemeIR; issues: GateIssue[] } {
	const { tokens: core, issues } = resolveCore(family, theme);
	const tokens: TokenSet = { ...core };
	const ctx: DeriveContext = { polarity: theme.polarity, tokens };

	// topological resolution of derived roles
	const pending = new Map(Object.entries(roleManifest.roles));
	while (pending.size > 0) {
		let progressed = false;
		for (const [name, spec] of pending.entries()) {
			const refs = roleRefs(spec);
			if (refs.every((r) => r in tokens)) {
				tokens[name] = deriveRole(ctx, spec);
				pending.delete(name);
				progressed = true;
			}
		}
		if (!progressed) {
			throw new Error(
				`${theme.id}: unresolvable manifest roles: ${[...pending.keys()].join(", ")} ` +
					`(missing deps: ${[...pending.values()]
						.flatMap((spec) => roleRefs(spec))
						.filter((r) => !(r in tokens))
						.join(", ")})`,
			);
		}
	}

	// ANSI roles resolve through the same dispatcher (memoized per context);
	// no batch step needed here.

	const ir: ThemeIR = {
		id: theme.id,
		label: theme.label,
		polarity: theme.polarity,
		familyMode: family.mode,
		tokens,
	};
	return { ir, issues };
}

export function resolvePackage(
	pkg: PackageDesign,
	roleManifest: RoleManifest,
): { themes: ThemeIR[]; issues: GateIssue[] } {
	const themes: ThemeIR[] = [];
	const issues: GateIssue[] = [];
	for (const family of pkg.families) {
		for (const theme of family.themes) {
			const r = resolveTheme(family, theme, roleManifest);
			themes.push(r.ir);
			for (const issue of r.issues) {
				issues.push({ ...issue, detail: `${theme.id}: ${issue.detail}` });
			}
		}
	}
	return { themes, issues };
}

/** Human-readable token report (used by the auditor and provenance queries). */
export function provenance(ir: ThemeIR, name: string): Token | undefined {
	return ir.tokens[name];
}
