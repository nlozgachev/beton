/**
 * targets/vscode/upstream.ts — the imported upstream registry.
 *
 * targets/vscode/schema/upstream-keys.txt is every colour id the shipped
 * workbench registers for the release the themes are built against (VS Code
 * 1.149). The pipeline diffs the manifest against it: an unassigned key is a
 * visible task, not a silent fallback to stock defaults.
 *
 * The list is extracted from the registration function in the bundle
 * (`Ie("some.color.id", …)` in workbench.desktop.main.js) plus the `git`
 * extension's contributed colours, which are registered outside the platform.
 * Re-extract it when bumping the supported VS Code release:
 *
 *   node -e 'const src=require("fs").readFileSync(process.argv[1],"utf8");
 *     const ids=new Set([...src.matchAll(/\bIe\("([a-z][A-Za-z0-9]*(?:\.[A-Za-z0-9]+)*)"/g)].map(m=>m[1]));
 *     console.log([...ids].sort().join("\n"))' \
 *     "/Applications/Visual Studio Code.app/Contents/Resources/app/out/vs/workbench/workbench.desktop.main.js"
 *
 * Do not add non-colour tokens (fontSize.*, cornerRadius.*, workbench.action.*):
 * a registry containing them makes the drift report understate real gaps.
 */

import { readFileSync } from "node:fs";
import path from "node:path";

const SCHEMA_DIR = path.join(import.meta.dirname, "..", "schema");

export function loadUpstreamKeys(): string[] {
	return readFileSync(path.join(SCHEMA_DIR, "upstream-keys.txt"), "utf8")
		.split("\n")
		.map((s) => s.trim())
		.filter(Boolean);
}

export function unassignedKeys(manifest: { keys: Record<string, unknown> }): string[] {
	const declared = new Set(Object.keys(manifest.keys).filter((k) => !k.startsWith("_")));
	return loadUpstreamKeys().filter((k) => !declared.has(k));
}
