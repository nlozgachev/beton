/**
 * pipeline/audit.ts — the published contrast report.
 *
 * The README links verify/reports/contrast.md, so the report is a build
 * artifact like the themes: `--check` exits non-zero when the committed copy
 * has drifted from the generator's numbers.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { REPO_ROOT, audit, writeAuditReport } from "@beton/verify";

const { values } = parseArgs({ options: { check: { type: "boolean" } } });

if (values.check) {
	const committed = path.join(REPO_ROOT, "verify", "reports", "contrast.md");
	let actual: string | undefined;
	try {
		actual = readFileSync(committed, "utf8");
	} catch {
		console.error("contrast: verify/reports/contrast.md is missing — run 'pnpm contrast'");
	}
	if (actual !== undefined && actual !== audit()) {
		console.error("contrast: verify/reports/contrast.md drifted from the generated report — run 'pnpm contrast'");
	}
	if (actual === undefined || actual !== audit()) {
		process.exitCode = 1;
	} else {
		console.log("contrast report is current");
	}
} else {
	const file = writeAuditReport();
	console.log(`contrast audit written to ${file}`);
}
