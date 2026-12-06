/**
 * pipeline/package.ts — build a publishable VSIX per extension.
 *
 * The Marketplace renders each README with relative image paths rewritten to
 * absolute ones. vsce's --githubBranch flag infers the repository root and
 * ignores the manifest's "directory" field, which points at the wrong path in
 * a monorepo (beton/hero.png, not hero.png). So the base URL is derived here
 * from repository.url and repository.directory: one source of truth, and the
 * same value the extension-editing linter checks.
 */

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { REPO_ROOT } from "@beton/verify";

const PACKAGES = ["beton", "beton-brut"] as const;
const VSCE = "@vscode/vsce@4.1.1";

interface Manifest {
	name: string;
	repository?: { url?: string; directory?: string };
}

/** https://github.com/owner/repo/raw/HEAD/<directory> — no trailing slash. */
export function imageBase(manifest: Manifest): string {
	const url = manifest.repository?.url;
	if (!url) throw new Error(`${manifest.name}: package.json has no repository.url`);
	const parsed = new URL(url);
	if (parsed.protocol !== "https:") {
		throw new Error(`${manifest.name}: repository.url must use https, got ${parsed.protocol}`);
	}
	if (!parsed.hostname.endsWith("github.com") && !parsed.hostname.endsWith("gitlab.com")) {
		throw new Error(`${manifest.name}: raw-file base is only defined for github.com and gitlab.com`);
	}
	const directory = manifest.repository?.directory;
	const repo = parsed.pathname.replace(/\.git$/u, "").replaceAll(/^\/|\/$/gu, "");
	return `${parsed.origin}/${repo}/raw/HEAD${directory ? `/${directory}` : ""}`;
}

export function vsixPath(manifest: Manifest): string {
	return path.join(REPO_ROOT, `${manifest.name}.vsix`);
}

function packageOne(dir: string): string {
	const manifest = JSON.parse(readFileSync(path.join(dir, "package.json"), "utf8")) as Manifest;
	const out = vsixPath(manifest);
	execFileSync(
		"npx",
		["--yes", VSCE, "package", "--no-dependencies", "--baseImagesUrl", imageBase(manifest), "-o", out],
		{ cwd: dir, stdio: "inherit" },
	);
	return out;
}

function main(): void {
	const { positionals } = parseArgs({ allowPositionals: true });
	const [only] = positionals;
	if (positionals.length > 1 || (only !== undefined && !PACKAGES.includes(only as never))) {
		console.error(`Usage: pnpm package [${PACKAGES.join("|")}]`);
		process.exitCode = 1;
		return;
	}
	for (const name of only === undefined ? PACKAGES : [only as (typeof PACKAGES)[number]]) {
		packageOne(path.join(REPO_ROOT, name));
	}
	console.log("\nVSIX files written to the repository root");
}

if (import.meta.filename === process.argv[1]) main();
