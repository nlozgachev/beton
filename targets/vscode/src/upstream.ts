/**
 * targets/vscode/upstream.ts — the imported upstream registry.
 *
 * targets/vscode/schema/ vendors the registerColor() key list from
 * microsoft/vscode (platform/theme/common/colors) per release. The pipeline
 * diffs the manifest against it: an unassigned key is a visible task, not a
 * silent fallback to stock defaults. Decoration families registered outside
 * the platform registry (gitDecoration.*, testing.*, debug.*, notebook.*)
 * are not in this list and need their own vendoring pass.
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
