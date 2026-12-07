/**
 * pipeline/publish.ts — publish built VSIX files to the Marketplace.
 *
 * Authentication is delegated to vsce: --oidc uses GitHub Actions trusted
 * publishing (no stored secret), --pat uses a Personal Access Token. Building
 * and publishing are separate steps so the same command works locally and in
 * CI.
 *
 * Usage:
 *   pnpm run publish --oidc              # from a GitHub Actions workflow
 *   pnpm run publish --pat $VSCE_PAT     # locally
 *   pnpm run publish --oidc beton        # one extension only
 *
 * Invoke through `pnpm run`, not bare `pnpm publish`: the latter is pnpm's
 * own registry command and rejects these flags. pnpm forwards flags after
 * the script name, so `--` is neither needed nor accepted (it would be
 * passed through to the script as a literal argument).
 */

import { execFileSync } from "node:child_process";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { REPO_ROOT } from "@beton/verify";

const PACKAGES = ["beton", "beton-brut"] as const;
const VSCE = "@vscode/vsce@4.1.1";

interface Manifest {
	name: string;
}

function vsixPath(manifest: Manifest): string {
	return path.join(REPO_ROOT, `${manifest.name}.vsix`);
}

function main(): void {
	const { values, positionals } = parseArgs({
		options: {
			oidc: { type: "boolean" },
			pat: { type: "string" },
			"pre-release": { type: "boolean" },
		},
		allowPositionals: true,
	});
	const [only] = positionals;
	const chosen = only === undefined ? PACKAGES : [only];
	if (positionals.length > 1 || (only !== undefined && !PACKAGES.includes(only as never))) {
		console.error(`Usage: pnpm run publish [--oidc | --pat <token>] [--pre-release] [${PACKAGES.join("|")}]`);
		process.exitCode = 1;
		return;
	}
	if (!values.oidc && !values.pat) {
		console.error("publish: pass --oidc (CI) or --pat <token>");
		process.exitCode = 1;
		return;
	}

	for (const name of chosen as readonly string[]) {
		const dir = path.join(REPO_ROOT, name);
		const manifest = JSON.parse(readFileSync(path.join(dir, "package.json"), "utf8")) as Manifest;
		const vsix = vsixPath(manifest);
		if (!existsSync(vsix)) {
			console.error(`publish: ${path.relative(REPO_ROOT, vsix)} is missing — run "pnpm package" first`);
			process.exitCode = 1;
			return;
		}
		const auth = values.oidc ? ["--oidc"] : ["--pat", values.pat!];
		const pre = values["pre-release"] ? ["--pre-release"] : [];
		execFileSync("npx", ["--yes", VSCE, "publish", "--packagePath", vsix, ...auth, ...pre], {
			cwd: dir,
			stdio: "inherit",
		});
	}
}

main();
