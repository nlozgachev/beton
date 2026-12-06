/**
 * pipeline/logos.ts — package icons from the hand-drawn marks.
 *
 * Render each extension's tracked icon.svg to icon.png. The mark sits on a concrete-white
 * rounded square, so it survives both the white marketplace listing and
 * dark editor UIs.
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { REPO_ROOT } from "@beton/verify";

const SEALS = ["beton", "beton-brut"] as const;
const BADGE = "#EAEAEA"; // the Brut light surface — concrete

const previewDir = path.join(REPO_ROOT, "preview", "generated");
mkdirSync(previewDir, { recursive: true });

for (const name of SEALS) {
	const outDir = path.join(REPO_ROOT, name);
	const source = readFileSync(path.join(outDir, "icon.svg"), "utf8");

	// badge render: the mark (600x520 viewBox) centred on a concrete square
	const badge = `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256">
  <rect width="256" height="256" rx="52" fill="${BADGE}"/>
  <svg x="30" y="44" width="196" height="170" viewBox="0 0 600 520">${source.replace(/^[\s\S]*?<svg[^>]*>/u, "").replace(/<\/svg>\s*$/u, "")}</svg>
</svg>`;
	const image = await sharp(Buffer.from(badge)).png().toBuffer();
	writeFileSync(path.join(outDir, "icon.png"), image);
	writeFileSync(path.join(previewDir, `${name}-seal.svg`), source);
	writeFileSync(path.join(previewDir, `${name}.png`), image);
	console.log(`${name}: icon.png (badge 256px)`);
}
