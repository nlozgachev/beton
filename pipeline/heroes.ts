import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { constants } from "node:fs";
import { access, cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Readable, Writable } from "node:stream";
import { setTimeout as delay } from "node:timers/promises";
import { parseArgs } from "node:util";
import type { ThemeIR } from "@beton/ir";
import { assembleTheme, emitColors, loadKeyManifest } from "@beton/target-vsc";
import { REPO_ROOT, resolveAllPackages } from "@beton/verify";
import sharp from "sharp";

const HEROES = {
	beton: { title: "Beton", file: "oklch.ts", symbol: "hexToOk", themes: ["mahogany", "pine", "linen"] },
	"beton-brut": {
		title: "Beton Brut",
		file: "solve.ts",
		symbol: "blendOver",
		themes: ["lavender", "moss", "marigold"],
	},
} as const;
type PackageName = keyof typeof HEROES;

const VIEWPORT = { width: 1440, height: 557, deviceScaleFactor: 2, mobile: false };
const LINE_HEIGHT = 27;
const SETTINGS = {
	"workbench.iconTheme": "vscode-modern-icons",
	"workbench.startupEditor": "none",
	"workbench.editor.enablePreview": false,
	"workbench.editor.labelFormat": "short",
	"workbench.tree.renderIndentGuides": "none",
	"workbench.secondarySideBar.defaultVisibility": "hidden",
	"window.titleBarStyle": "custom",
	"window.commandCenter": false,
	"window.controlsStyle": "hidden",
	"editor.fontFamily": "Iosevka",
	"editor.fontSize": 17,
	"editor.lineHeight": LINE_HEIGHT,
	"editor.padding.top": 4,
	"editor.cursorBlinking": "solid",
	"editor.minimap.enabled": false,
	"editor.stickyScroll.enabled": false,
	"editor.guides.bracketPairs": false,
	"editor.inlayHints.enabled": "off",
	"editor.codeLens": false,
	"editor.hover.enabled": false,
	"editor.smoothScrolling": false,
	"editor.scrollBeyondLastLine": true,
	"editor.mouseWheelScrollSensitivity": 1,
	"breadcrumbs.enabled": false,
	"git.enabled": false,
	"chat.disableAIFeatures": true,
	"security.workspace.trust.enabled": false,
	"update.mode": "none",
	"telemetry.telemetryLevel": "off",
	"extensions.autoUpdate": false,
	"extensions.autoCheckUpdates": false,
};

interface Reply {
	id?: number;
	result?: unknown;
	error?: { message: string };
}

// Electron's DevTools pipe is private to this process and uses NUL-delimited JSON.
function devTools(child: ChildProcess) {
	const input = child.stdio[3] as Writable;
	const output = child.stdio[4] as Readable;
	const pending = new Map<number, (reply: Reply) => void>();
	let nextId = 0;
	let chunk = "";
	output.setEncoding("utf8").on("data", (data: string) => {
		chunk += data;
		let end = chunk.indexOf("\0");
		while (end !== -1) {
			const reply = JSON.parse(chunk.slice(0, end)) as Reply;
			chunk = chunk.slice(end + 1);
			if (reply.id !== undefined) pending.get(reply.id)?.(reply);
			end = chunk.indexOf("\0");
		}
	});

	function fail(error: Error) {
		for (const receive of pending.values()) receive({ error: { message: error.message } });
	}
	input.on("error", fail);
	output.on("error", fail);
	child.on("error", fail);
	child.once("exit", (code, signal) => fail(new Error(`VS Code exited (${code ?? signal})`)));

	return function send<T>(method: string, params: Record<string, unknown> = {}, sessionId?: string): Promise<T> {
		if (child.exitCode !== null || child.signalCode !== null) {
			return Promise.reject(new Error("The capture window is closed."));
		}
		return new Promise((resolve, reject) => {
			const id = ++nextId;
			const timer = setTimeout(() => {
				pending.delete(id);
				reject(new Error(`${method} timed out`));
			}, 10_000);
			pending.set(id, (reply) => {
				clearTimeout(timer);
				pending.delete(id);
				if (reply.error) reject(new Error(`${method}: ${reply.error.message}`));
				else resolve(reply.result as T);
			});
			input.write(JSON.stringify({ id, method, params, sessionId }) + "\0");
		});
	};
}

async function waitFor<T>(read: () => Promise<T | undefined | false>, label: string): Promise<T> {
	for (let attempt = 0; attempt < 50; attempt++) {
		const result = await read();
		if (result) return result;
		await delay(150);
	}
	throw new Error(`Could not see ${label} in VS Code`);
}

type Send = ReturnType<typeof devTools>;

async function workbench(send: Send) {
	const target = await waitFor(async () => {
		const { targetInfos } = await send<{ targetInfos: { targetId: string; type: string; url: string }[] }>(
			"Target.getTargets",
		);
		return targetInfos.find((item) => item.type === "page" && item.url.includes("workbench.html"));
	}, "the capture window");
	const { sessionId } = await send<{ sessionId: string }>("Target.attachToTarget", {
		targetId: target.targetId,
		flatten: true,
	});
	const call = <T>(method: string, params: Record<string, unknown> = {}) => send<T>(method, params, sessionId);
	async function evaluate<T>(expression: string): Promise<T> {
		const reply = await call<{ result: { value: T }; exceptionDetails?: { text: string } }>("Runtime.evaluate", {
			expression,
			returnByValue: true,
		});
		if (reply.exceptionDetails) throw new Error(reply.exceptionDetails.text);
		return reply.result.value;
	}
	await waitFor(() => evaluate<boolean>('Boolean(document.querySelector(".monaco-workbench"))'), "the workbench");
	await call("Emulation.setDeviceMetricsOverride", VIEWPORT);
	await call("DOM.enable");
	await call("CSS.enable");
	return { call, evaluate };
}

type Workbench = Awaited<ReturnType<typeof workbench>>;

async function prepareThemes(directory: string, packages: PackageName[]) {
	const manifest = loadKeyManifest();
	const resolved = resolveAllPackages();
	const themes = new Map<string, { ir: ThemeIR; background: string }>();
	for (const name of packages) {
		const { themes: all } = resolved.find(({ pkg }) => pkg.packageDir === name)!;
		const extension = path.join(directory, `beton-capture.${name}-0.0.0`);
		await mkdir(extension, { recursive: true });
		const entries = [];
		for (const id of HEROES[name].themes) {
			const ir = all.find((item) => item.id === id);
			if (!ir) throw new Error(`Missing theme ${id}`);
			const file = `${id}.json`;
			const colors = emitColors(ir, manifest);
			await writeFile(path.join(extension, file), JSON.stringify(assembleTheme(ir, colors, ir.label)));
			entries.push({ label: ir.label, uiTheme: ir.polarity === "dark" ? "vs-dark" : "vs", path: `./${file}` });
			themes.set(id, { ir, background: colors["editor.background"]! });
		}
		await writeFile(
			path.join(extension, "package.json"),
			JSON.stringify({
				name,
				version: "0.0.0",
				publisher: "beton-capture",
				engines: { vscode: "^1.80.0" },
				contributes: { themes: entries },
			}),
		);
	}
	return themes;
}

async function alignDefinition(editor: Workbench, symbol: string, line: number, functionColor: string) {
	const definition = `export function ${symbol}(`;
	const readPosition = () =>
		editor.evaluate<{ x: number; y: number; line: number } | undefined>(`(() => {
		const editor = document.querySelector(".monaco-editor");
		if (!editor) return;
		const box = editor.getBoundingClientRect();
		const first = [...editor.querySelectorAll(".line-numbers")].find((number) => {
			const top = number.getBoundingClientRect().top - box.top;
			return Number(number.textContent) && top >= -2 && top < box.height;
		});
		if (first) return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2), line: Number(first.textContent) };
	})()`);
	for (let i = 0; i < 6; i++) {
		const position = await waitFor(readPosition, "editor line numbers");
		if (position.line === line) break;
		await editor.call("Input.dispatchMouseEvent", {
			type: "mouseWheel",
			x: position.x,
			y: position.y,
			deltaX: 0,
			deltaY: (line - position.line) * LINE_HEIGHT,
		});
		await delay(150);
	}
	const [r, g, b] = functionColor
		.slice(1)
		.match(/../gu)!
		.map((hex) => parseInt(hex, 16));
	await waitFor(
		() =>
			editor.evaluate<boolean>(`(() => {
		const editor = document.querySelector(".monaco-editor");
		const rows = [...editor.querySelectorAll(".view-lines .view-line")];
		const index = rows.findIndex((row) => row.textContent.replaceAll("\\u00a0", " ").startsWith(${JSON.stringify(definition)}));
		if (index < 0) return false;
		const row = rows[index];
		const top = row.getBoundingClientRect().top - editor.getBoundingClientRect().top;
		if (top < 0 || top >= ${LINE_HEIGHT}) return false;
		const token = [...row.querySelectorAll("span")].find((span) => !span.children.length && span.textContent === ${JSON.stringify(symbol)});
		if (!token || getComputedStyle(token).color !== "rgb(${r}, ${g}, ${b})") return false;
		document.querySelector("[data-beton-hero-symbol]")?.removeAttribute("data-beton-hero-symbol");
		token.setAttribute("data-beton-hero-symbol", "");

		// Monaco keeps earlier rows in the DOM, including a partially visible row below the tabs.
		for (const previous of rows.slice(0, index)) previous.style.visibility = "hidden";
		for (const number of editor.querySelectorAll(".line-numbers")) {
			if (Number(number.textContent) < ${line}) number.style.visibility = "hidden";
		}
		const firstVisible = rows.find((item) => {
			const bounds = item.getBoundingClientRect();
			return bounds.bottom > editor.getBoundingClientRect().top && getComputedStyle(item).visibility === "visible";
		});
		return firstVisible === row;
	})()`),
		`${symbol} as the first visible source line`,
	);
}

async function capture(
	editor: Workbench,
	cli: string,
	profile: string[],
	env: NodeJS.ProcessEnv,
	settingsFile: string,
	source: string,
	symbol: string,
	theme: { ir: ThemeIR; background: string },
) {
	const { label, tokens } = theme.ir;
	const lines = (await readFile(source, "utf8")).split("\n");
	const line = lines.findIndex((text) => text.startsWith(`export function ${symbol}(`)) + 1;
	if (!line) throw new Error(`No definition of ${symbol} in ${source}`);
	execFileSync(cli, [...profile, "--reuse-window", "--goto", `${source}:${line + 4}:1`], {
		env,
		timeout: 15_000,
		stdio: "pipe",
	});
	await writeFile(settingsFile, JSON.stringify({ ...SETTINGS, "workbench.colorTheme": label, "window.title": label }));
	await waitFor(
		() =>
			editor.evaluate<boolean>(`(() => {
		const workbench = document.querySelector(".monaco-workbench");
		return document.title === ${JSON.stringify(label)}
			&& document.querySelector(".tab.active")?.getAttribute("aria-label") === ${JSON.stringify(path.basename(source))}
			&& getComputedStyle(workbench).getPropertyValue("--vscode-editor-background").trim().toLowerCase() === ${JSON.stringify(theme.background.toLowerCase())}
			&& [...document.querySelectorAll(".file-icon")].some((icon) => getComputedStyle(icon, "::before").maskImage.includes("theme-modern-icons"));
	})()`),
		`${label} with VS Code Modern Icons`,
	);
	await alignDefinition(editor, symbol, line, tokens["fn"]!.hex);
	const { root } = await editor.call<{ root: { nodeId: number } }>("DOM.getDocument", { depth: 0 });
	const { nodeId } = await editor.call<{ nodeId: number }>("DOM.querySelector", {
		nodeId: root.nodeId,
		selector: "[data-beton-hero-symbol]",
	});
	const { fonts } = await editor.call<{ fonts: { familyName: string; glyphCount: number }[] }>(
		"CSS.getPlatformFontsForNode",
		{ nodeId },
	);
	if (!fonts.some((font) => font.familyName === SETTINGS["editor.fontFamily"] && font.glyphCount > 0)) {
		throw new Error("Install Iosevka before capturing the heroes. VS Code rendered the sample in a fallback font.");
	}
	const { data } = await editor.call<{ data: string }>("Page.captureScreenshot", {
		format: "png",
		fromSurface: true,
		captureBeyondViewport: false,
	});
	const image = sharp(Buffer.from(data, "base64"));
	const { width, height } = await image.metadata();
	if (
		width !== VIEWPORT.width * VIEWPORT.deviceScaleFactor ||
		height !== VIEWPORT.height * VIEWPORT.deviceScaleFactor
	) {
		throw new Error(`${label} captured at ${width}×${height} pixels, outside the hero layout`);
	}
	console.log(`${label}: ${path.basename(source)} at line ${line}`);
	return image.withIccProfile("srgb", { attach: false }).png().toBuffer();
}

async function compose(name: PackageName, captures: Buffer[]) {
	const logo = (await readFile(path.join(REPO_ROOT, name, "icon.svg"), "utf8"))
		.replace(/^\s*<svg[^>]*>/u, "")
		.replace(/<\/svg>\s*$/u, "")
		.replace('fill="#000"', 'fill="#211c16"');
	const frames = [
		{ x: 216, y: 171, width: 1132, shadow: 15 },
		{ x: 132, y: 323, width: 1228, shadow: 16 },
		{ x: 64, y: 475, width: 1312, shadow: 18 },
	];
	const panels = frames.map(({ x, y, width, shadow }, i) => {
		const height = Math.round((width * VIEWPORT.height) / VIEWPORT.width);
		return `<defs>
  <clipPath id="frame-${i}"><rect x="${x}" y="${y}" width="${width}" height="${height}" rx="12"/></clipPath>
  <filter id="shadow-${i}" x="-20%" y="-30%" width="140%" height="180%"><feGaussianBlur stdDeviation="${shadow}"/></filter>
</defs>
<rect x="${x + 4}" y="${y + 16}" width="${width - 8}" height="${height - 6}" rx="12"
  fill="#21201e" opacity="${i === 2 ? 0.25 : 0.2}" filter="url(#shadow-${i})"/>
<image x="${x}" y="${y}" width="${width}" height="${height}" clip-path="url(#frame-${i})" preserveAspectRatio="none"
  href="data:image/png;base64,${captures[i]!.toString("base64")}"/>
<rect x="${x + 0.5}" y="${y + 0.5}" width="${width - 1}" height="${height - 1}" rx="11.5"
  fill="none" stroke="#bbb4ae" stroke-opacity="0.22"/>`;
	});
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1440" height="1043">
<rect width="1440" height="1043" rx="24" fill="#e9e9e9"/>
<svg x="64" y="51" width="98" height="85" viewBox="0 0 600 520">${logo}</svg>
<text x="190" y="122" fill="#211c16" font-family="Helvetica Neue, sans-serif" font-size="88" font-weight="750" letter-spacing="-4">${HEROES[name].title}</text>
${panels.join("\n")}
</svg>`;
	return sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toBuffer();
}

async function main() {
	const { positionals, values } = parseArgs({
		allowPositionals: true,
		options: { app: { type: "string" }, help: { type: "boolean" } },
	});
	const usage = "Usage: pnpm heroes [beton|beton-brut] [--app /path/to/Visual Studio Code.app]";
	if (values.help) return console.log(usage);
	if (positionals.length > 1 || (positionals[0] && !Object.hasOwn(HEROES, positionals[0]))) throw new Error(usage);
	const packages = (positionals.length > 0 ? positionals : Object.keys(HEROES)) as PackageName[];
	const contents = path.join(values.app ?? "/Applications/Visual Studio Code.app", "Contents");
	const executable = path.join(contents, "MacOS", "Code");
	const cli = path.join(contents, "Resources", "app", "bin", "code");
	await Promise.all([access(executable, constants.X_OK), access(cli, constants.X_OK)]);

	const stage = await mkdtemp(path.join(tmpdir(), "beton-heroes-"));
	const workspace = path.join(stage, "beton");
	const extensions = path.join(stage, "extensions");
	const settingsFile = path.join(stage, "user", "User", "settings.json");
	const profile = [`--user-data-dir=${path.join(stage, "user")}`, `--extensions-dir=${extensions}`];
	const env = { ...process.env };
	delete env["VSCODE_IPC_HOOK_CLI"];
	delete env["ELECTRON_RUN_AS_NODE"];
	let child: ChildProcess | undefined;
	try {
		const themes = await prepareThemes(extensions, packages);
		await Promise.all(
			["design", "ir", "kernel/test", "targets", "verify"].map((dir) =>
				mkdir(path.join(workspace, dir), { recursive: true }),
			),
		);
		await Promise.all(
			["kernel/src", "kernel/package.json", "package.json"].map((file) =>
				cp(path.join(REPO_ROOT, file), path.join(workspace, file), { recursive: true }),
			),
		);
		await mkdir(path.dirname(settingsFile), { recursive: true });
		const label = themes.get(HEROES[packages[0]!].themes[0])!.ir.label;
		await writeFile(
			settingsFile,
			JSON.stringify({ ...SETTINGS, "workbench.colorTheme": label, "window.title": label }),
		);
		child = spawn(
			executable,
			[
				...profile,
				"--remote-debugging-pipe",
				"--skip-welcome",
				"--skip-release-notes",
				"--new-window",
				workspace,
				path.join(workspace, "kernel/src/solve.ts"),
				path.join(workspace, "kernel/src/oklch.ts"),
			],
			{ env, stdio: ["ignore", "ignore", "inherit", "pipe", "pipe"] },
		);
		const editor = await workbench(devTools(child));
		const output = new Map<PackageName, Buffer>();
		for (const name of packages) {
			const hero = HEROES[name];
			const shots = [];
			for (const id of hero.themes) {
				shots.push(
					await capture(
						editor,
						cli,
						profile,
						env,
						settingsFile,
						path.join(workspace, "kernel", "src", hero.file),
						hero.symbol,
						themes.get(id)!,
					),
				);
			}
			output.set(name, await compose(name, shots));
		}
		for (const [name, image] of output) {
			await writeFile(path.join(REPO_ROOT, name, "hero.png"), image);
			console.log(`${name}/hero.png written`);
		}
	} finally {
		if (child && child.exitCode === null && child.signalCode === null) {
			const exited = new Promise<void>((resolve) => child!.once("exit", () => resolve()));
			child.kill();
			await Promise.race([exited, delay(3000)]);
			if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
		}
		await rm(stage, { recursive: true, force: true });
	}
}

await main().catch((error: unknown) => {
	console.error(error instanceof Error ? error.message : error);
	process.exitCode = 1;
});
