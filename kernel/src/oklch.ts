/**
 * kernel/oklch.ts — OKLCH, the kernel's construction space.
 *
 * OKLab/Ottosson matrices, sRGB roundtrip, and gamut mapping (chroma
 * bisection per CSS Color 4's spirit; lightness pivot optional). All ladder
 * solving, hue work and chroma decisions happen here.
 */

import { hexFromLinear, hexToRgb, linearSrgb } from "./color.ts";

export interface OkLch {
	L: number; // 0..1
	C: number; // 0..~0.37
	H: number; // 0..360
}

// sRGB -> OKLab (Björn Ottosson, public domain)
function okFromLinearSrgb([r, g, b]: [number, number, number]): [number, number, number] {
	const l = 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b;
	const m = 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b;
	const s = 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b;
	const lRoot = Math.cbrt(l);
	const mRoot = Math.cbrt(m);
	const sRoot = Math.cbrt(s);
	return [
		0.2104542553 * lRoot + 0.793617785 * mRoot - 0.0040720468 * sRoot,
		1.9779984951 * lRoot - 2.428592205 * mRoot + 0.4505937099 * sRoot,
		0.0259040371 * lRoot + 0.7827717662 * mRoot - 0.808675766 * sRoot,
	];
}

function okToLinearSrgb(L: number, a: number, b: number): [number, number, number] {
	const lRoot = L + 0.3963377774 * a + 0.2158037575 * b;
	const mRoot = L - 0.1055613458 * a - 0.0638541728 * b;
	const sRoot = L - 0.0894841775 * a - 1.291485548 * b;
	const l = lRoot ** 3;
	const m = mRoot ** 3;
	const s = sRoot ** 3;
	return [
		4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
		-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
		-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
	];
}

export function hexToOk(hex: string): OkLch {
	const [L, a, b] = okFromLinearSrgb(linearSrgb(hex));
	const C = Math.hypot(a, b);
	const H = C < 1e-7 ? 0 : ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
	return { L, C, H };
}

/** OKLCH -> hex. null if the full (L,C,H) point is out of sRGB gamut. */
export function okToHexFullGamut(L: number, C: number, H: number): string | null {
	const h = (H * Math.PI) / 180;
	const [r, g, b] = okToLinearSrgb(L, C * Math.cos(h), C * Math.sin(h));
	return hexFromLinear(r, g, b);
}

/** OKLCH -> hex, always returns a color: chroma is reduced until in gamut. */
export function okToHex(L: number, C: number, H: number): string {
	const h = (H * Math.PI) / 180;
	const [r, g, b] = okToLinearSrgb(L, C * Math.cos(h), C * Math.sin(h));
	const hex = hexFromLinear(r, g, b);
	if (hex) return hex;
	// chroma bisection: the largest in-gamut chroma at this L,H.
	// lo=0 is always in gamut (neutral gray), so the final call succeeds.
	let lo = 0;
	let hi = C;
	for (let i = 0; i < 30; i++) {
		const mid = (lo + hi) / 2;
		const [r2, g2, b2] = okToLinearSrgb(L, mid * Math.cos(h), mid * Math.sin(h));
		if (hexFromLinear(r2, g2, b2)) lo = mid;
		else hi = mid;
	}
	const [r3, g3, b3] = okToLinearSrgb(L, lo * Math.cos(h), lo * Math.sin(h));
	return hexFromLinear(r3, g3, b3) ?? "#000000";
}

/** Maximum in-gamut chroma at (L,H). */
export function okCmax(L: number, H: number): number {
	let lo = 0;
	let hi = 0.4;
	for (let i = 0; i < 30; i++) {
		const mid = (lo + hi) / 2;
		const h = (H * Math.PI) / 180;
		const [r, g, b] = okToLinearSrgb(L, mid * Math.cos(h), mid * Math.sin(h));
		if (hexFromLinear(r, g, b)) lo = mid;
		else hi = mid;
	}
	return lo;
}

/** Is (L,C,H) inside sRGB? */
export function okInGamut(L: number, C: number, H: number): boolean {
	const h = (H * Math.PI) / 180;
	const [r, g, b] = okToLinearSrgb(L, C * Math.cos(h), C * Math.sin(h));
	return r >= -0.0015 && r <= 1.0015 && g >= -0.0015 && g <= 1.0015 && b >= -0.0015 && b <= 1.0015;
}

/** Hex -> 8-bit channel triple (terminal/ANSI targets need it). */
export function hexChannels(hex: string): [number, number, number] {
	return hexToRgb(hex);
}
