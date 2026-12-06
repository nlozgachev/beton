/**
 * targets/terminal — the trivial projection: the same IR tokens the vscode
 * target consumes, bound to ANSI-16 and emitted as generic palette JSON.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { contrast } from "@beton/kernel";
import type { ThemeIR } from "@beton/ir";

export interface TerminalKeySpec {
	value?: string;
	fg?: string;
	bg?: string;
	floor?: string;
}

export interface TerminalManifest {
	floors: Record<string, number>;
	keys: Record<string, TerminalKeySpec>;
}

const MANIFEST_PATH = path.join(import.meta.dirname, "..", "manifest", "terminal.keys.json");

export function loadTerminalManifest(): TerminalManifest {
	return JSON.parse(readFileSync(MANIFEST_PATH, "utf8")) as TerminalManifest;
}

export function emitTerminal(ir: ThemeIR, manifest: TerminalManifest): Record<string, string> {
	const colors: Record<string, string> = {};
	for (const [key, spec] of Object.entries(manifest.keys)) {
		if (key.startsWith("_")) continue;
		const role = spec.fg ?? spec.value;
		if (!role) throw new Error(`terminal key ${key}: needs 'value' or 'fg'`);
		colors[key] = ir.tokens[role]!.hex;
	}
	return colors;
}

export function assembleTerminal(ir: ThemeIR, colors: Record<string, string>): Record<string, unknown> {
	return {
		name: ir.label,
		type: ir.polarity,
		colors,
	};
}

export function verifyTerminal(ir: ThemeIR, manifest: TerminalManifest, colors: Record<string, string>): string[] {
	const problems: string[] = [];
	for (const [key, spec] of Object.entries(manifest.keys)) {
		if (!spec.fg || !spec.bg) continue;
		const bg = spec.bg === "background" ? colors["background"]! : ir.tokens[spec.bg]!.hex;
		const f = contrast(colors[key]!, bg);
		const floor = manifest.floors[spec.floor ?? "text"]!;
		if (f < floor) problems.push(`${key}: ${f.toFixed(2)}:1 < ${spec.floor ?? "text"}`);
	}
	return problems;
}
