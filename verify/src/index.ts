/**
 * verify — property tests, contrast auditor, golden renders.
 *
 * The verification tiers of the pipeline:
 *  1. property tests (test/): the solver never emits an infeasible theme,
 *     determinism holds, provenance is total.
 *  2. contrast auditor (audit.ts): the README's published contrast claims
 *     are regenerated from the same kernel math — docs cannot drift.
 *  3. golden renders (golden.ts): every theme rendered through real VS Code
 *     grammars (Shiki); snapshots diffed, visuals eyeballed.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { loadPackageDesign, listPackageDesigns, type PackageDesign } from "@beton/design";
import { resolvePackage, type ThemeIR } from "@beton/ir";
import { loadKeyManifest } from "@beton/target-vsc";

const REPO_ROOT = path.resolve(import.meta.dirname, "..", "..");

export interface ResolvedPackage {
	pkg: PackageDesign;
	themes: ThemeIR[];
	issues: ReturnType<typeof resolvePackage>["issues"];
}

export function resolveAllPackages(): ResolvedPackage[] {
	const manifest = loadKeyManifest();
	return listPackageDesigns().map((name) => {
		const pkg = loadPackageDesign(name);
		const { themes, issues } = resolvePackage(pkg, manifest);
		return { pkg, themes, issues };
	});
}

export { REPO_ROOT, readFileSync };
export { audit, writeAuditReport } from "./audit.ts";
export { CORPUS, golden } from "./golden.ts";
