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

/**
 * Ids whose upstream default is `null`. Assigning one of these creates the
 * element rather than recolouring it: `tab.activeBorder` draws nothing until a
 * theme gives it a colour. The verify suite uses this to stop decorative
 * borders being added where the design signals with bands and tints.
 */
export function loadNullDefaultKeys(): Set<string> {
	return new Set(
		readFileSync(path.join(SCHEMA_DIR, "null-default-keys.txt"), "utf8")
			.split("\n")
			.map((s) => s.trim())
			.filter(Boolean),
	);
}

/** Manifest keys allowed to assign a null-default Border/Outline id. */
export function loadNullDefaultAllowlist(): Set<string> {
	return new Set(
		readFileSync(path.join(SCHEMA_DIR, "null-default-allowlist.txt"), "utf8")
			.split("\n")
			.map((s) => s.trim())
			.filter((s) => s !== "" && !s.startsWith("#")),
	);
}

/**
 * Ids VS Code actually registers (registerColor in src/vs plus colours
 * contributed by bundled extensions). Declaring anything else makes the editor
 * log "Property ... is not allowed".
 */
export function loadAllowedKeys(): Set<string> {
	return new Set(
		readFileSync(path.join(SCHEMA_DIR, "allowed-keys.txt"), "utf8")
			.split("\n")
			.map((s) => s.trim())
			.filter(Boolean),
	);
}

/**
 * Registered ids carrying a deprecation message. Themed anyway, they log
 * "This color is no longer used"; each has a live replacement.
 */
export function loadDeprecatedKeys(): Set<string> {
	return new Set(
		readFileSync(path.join(SCHEMA_DIR, "deprecated-keys.txt"), "utf8")
			.split("\n")
			.map((s) => s.trim())
			.filter(Boolean),
	);
}

/**
 * Ids whose registration sets needsTransparency: the schema requires a value
 * with an alpha channel that is not fully opaque, else the editor logs
 * "This color must be transparent or it will obscure content".
 */
export function loadTransparentKeys(): Set<string> {
	return new Set(
		readFileSync(path.join(SCHEMA_DIR, "transparent-keys.txt"), "utf8")
			.split("\n")
			.map((s) => s.trim())
			.filter(Boolean),
	);
}

export function unassignedKeys(manifest: { keys: Record<string, unknown> }): string[] {
	const declared = new Set(Object.keys(manifest.keys).filter((k) => !k.startsWith("_")));
	return loadUpstreamKeys().filter((k) => !declared.has(k));
}
