import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { loadPackageDesign, listPackageDesigns, type PackageDesign } from "@beton/design";
import { resolvePackage, type ThemeIR } from "@beton/ir";
import {
	assembleTheme,
	emitColors,
	type KeyManifest,
	loadKeyManifest,
	tokenDoc,
	unassignedKeys,
	validateTheme,
	verifyColors,
} from "@beton/target-vsc";
import {
	assembleTerminal,
	emitTerminal,
	loadTerminalManifest,
	type TerminalManifest,
	verifyTerminal,
} from "@beton/target-terminal";

const ROOT = path.resolve(import.meta.dirname, "..");
const OUTPUT_DIRS = ["themes", "tokens", "terminals"] as const;

interface Targets {
	vscode: KeyManifest;
	terminal: TerminalManifest;
}

interface Generated {
	outputs: Map<string, string>;
	problems: string[];
	warnings: number;
	themes: number;
}

function serialize(obj: unknown): string {
	return `${JSON.stringify(obj, null, "\t")}\n`;
}

function packageManifest(pkg: PackageDesign, file: string): string {
	const current = JSON.parse(readFileSync(file, "utf8"));
	const themes = pkg.families.flatMap((family) =>
		family.themes.map((theme) => ({
			label: theme.label,
			uiTheme: theme.polarity === "dark" ? "vs-dark" : "vs",
			path: `./themes/${theme.id}.json`,
		})),
	);
	themes.sort((a, b) => a.path.localeCompare(b.path, "en"));
	return serialize({ ...current, contributes: { ...current.contributes, themes } });
}

/** Every emitted artifact for one theme, plus the gate results behind them. */
function themeOutputs(
	ir: ThemeIR,
	pkg: PackageDesign,
	base: string,
	targets: Targets,
): { files: Map<string, string>; problems: string[] } {
	const colors = emitColors(ir, targets.vscode);
	const theme = assembleTheme(ir, colors, ir.label);
	const formatProblems = validateTheme(ir, theme);
	const terminalColors = emitTerminal(ir, targets.terminal);
	const gateProblems = [
		...(formatProblems.length > 0 ? formatProblems : verifyColors(ir, targets.vscode, colors)),
		...verifyTerminal(ir, targets.terminal, terminalColors),
	];
	const files = new Map([
		[path.join(base, "themes", `${ir.id}.json`), serialize(theme)],
		[path.join(base, "tokens", `${ir.id}.json`), serialize(tokenDoc(ir))],
		[path.join(base, "terminals", `${ir.id}.json`), serialize(assembleTerminal(ir, terminalColors))],
	]);
	return { files, problems: gateProblems.map((problem) => `${pkg.packageDir}/${ir.id}: ${problem}`) };
}

/** One package: resolve, emit, report gates, and flag files we no longer produce. */
function generatePackage(name: string, targets: Targets, result: Generated): void {
	const pkg = loadPackageDesign(name);
	const base = path.join(ROOT, pkg.packageDir);
	const { themes, issues } = resolvePackage(pkg, targets.vscode);
	console.log(`\n${pkg.displayName} (${themes.length} themes)`);
	for (const issue of issues) {
		const message = `${issue.gate}: ${issue.detail}`;
		if (issue.severity === "error") {
			result.problems.push(message);
		} else {
			console.log(`  [warn] ${message}`);
			result.warnings++;
		}
	}

	for (const ir of themes) {
		const themeFile = path.join(base, "themes", `${ir.id}.json`);
		if (result.outputs.has(themeFile)) {
			result.problems.push(`${pkg.packageDir}: duplicate theme ID ${ir.id}`);
			continue;
		}
		const { files, problems } = themeOutputs(ir, pkg, base, targets);
		for (const [file, content] of files) result.outputs.set(file, content);
		result.problems.push(...problems);
		result.themes++;
	}

	const manifest = path.join(base, "package.json");
	if (existsSync(manifest)) {
		result.outputs.set(manifest, packageManifest(pkg, manifest));
	} else {
		result.problems.push(`${path.relative(ROOT, manifest)}: required extension manifest is missing`);
	}

	for (const dir of OUTPUT_DIRS) {
		const directory = path.join(base, dir);
		if (!existsSync(directory)) continue;
		for (const file of readdirSync(directory)) {
			const output = path.join(directory, file);
			if (file.endsWith(".json") && !result.outputs.has(output)) {
				result.problems.push(`${path.relative(ROOT, output)}: obsolete generated file`);
			}
		}
	}
}

function checkOutputs(outputs: Map<string, string>, problems: string[]): void {
	for (const [file, expected] of outputs) {
		const relative = path.relative(ROOT, file);
		if (!existsSync(file)) {
			problems.push(`${relative}: generated file is missing`);
		} else if (readFileSync(file, "utf8") !== expected) {
			problems.push(`${relative}: drifted from generator output`);
		}
	}
}

function writeOutputs(outputs: Map<string, string>): void {
	for (const [file, content] of outputs) {
		mkdirSync(path.dirname(file), { recursive: true });
		writeFileSync(file, content);
	}
}

function main(): void {
	const { values, positionals } = parseArgs({
		options: { check: { type: "boolean" } },
		allowPositionals: true,
	});
	const names = listPackageDesigns();
	const [only] = positionals;
	if (positionals.length > 1 || (only !== undefined && !names.includes(only))) {
		console.error(`Usage: pnpm generate [--check] [${names.join("|")}]`);
		process.exitCode = 1;
		return;
	}

	const targets: Targets = { vscode: loadKeyManifest(), terminal: loadTerminalManifest() };
	const unassigned = unassignedKeys(targets.vscode);
	if (unassigned.length > 0) {
		console.log(
			`Upstream registry: ${unassigned.length} keys fall back to VS Code defaults:\n  ${unassigned.join(", ")}`,
		);
	}

	const result: Generated = { outputs: new Map(), problems: [], warnings: 0, themes: 0 };
	for (const name of only === undefined ? names : [only]) generatePackage(name, targets, result);

	if (values.check) checkOutputs(result.outputs, result.problems);

	if (result.problems.length > 0) {
		for (const problem of result.problems) console.error(`  [error] ${problem}`);
		process.exitCode = 1;
		return;
	}

	if (!values.check) writeOutputs(result.outputs);
	console.log(
		`\n${result.themes} themes ${values.check ? "checked" : "generated"} (${result.warnings} design warnings)`,
	);
}

main();
