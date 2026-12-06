/**
 * verify/audit.ts — the contrast auditor.
 *
 * Regenerates verify/reports/contrast.md from the same contrast formula
 * used by the generator.
 */

import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { contrast, hexToOk } from "@beton/kernel";
import type { GateIssue, ThemeIR } from "@beton/ir";
import { REPO_ROOT, resolveAllPackages } from "./index.ts";

const TEXT_ROLES = ["base_fg", "fn", "type", "literal", "kw", "comment"] as const;
const SURFACES = ["bg", "line", "sel"] as const;

function themeTable(ir: ThemeIR, issues: GateIssue[]): string {
	const lines: string[] = [
		`### ${ir.label} (${ir.polarity}, ${ir.familyMode})`,
		"",
		"| Role | Hex | OKLCH L × 100 | Background | Current line | Selection | Min |",
		"| --- | --- | --- | --- | --- | --- | --- |",
	];
	for (const role of TEXT_ROLES) {
		const hex = ir.tokens[role === "type" ? "type_fg" : role]!.hex;
		const L = (hexToOk(hex).L * 100).toFixed(1);
		const cs = SURFACES.map((s) => contrast(hex, ir.tokens[s]!.hex).toFixed(2));
		const min = Math.min(...cs.map(Number)).toFixed(2);
		lines.push(`| ${role} | \`${hex}\` | ${L} | ${cs.join(" | ")} | **${min}** |`);
	}
	lines.push("");
	const prefix = `${ir.id}: `;
	for (const issue of issues.filter((i) => i.detail.startsWith(prefix))) {
		lines.push(
			`- **${issue.severity === "error" ? "Error" : "Warning"}** · ${issue.gate} · ${issue.detail.slice(prefix.length)}`,
		);
	}
	if (lines.at(-1) !== "") lines.push("");
	return lines.join("\n");
}

export function audit(): string {
	const packages = resolveAllPackages();
	const out: string[] = [
		"# Contrast audit",
		"",
		"Generated with `pnpm contrast`. Ratios are measured against the editor background, current line, and selection.",
		"`base_fg` is the normal editor foreground. `base` in a warning refers to the underlying palette role used by the solver.",
		"",
	];
	for (const { pkg, themes, issues } of packages) {
		out.push(`## ${pkg.displayName}`, "");
		for (const ir of themes) out.push(themeTable(ir, issues));
	}
	return out.join("\n");
}

export function writeAuditReport(): string {
	const md = audit();
	const dir = path.join(REPO_ROOT, "verify", "reports");
	mkdirSync(dir, { recursive: true });
	const file = path.join(dir, "contrast.md");
	writeFileSync(file, md);
	return file;
}
