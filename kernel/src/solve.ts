/**
 * kernel/solve.ts — constrained construction: solving, toning, blending.
 *
 * These are the primitives the IR resolver uses. The defining operation of
 * the Beton design language is solving OKLCH lightness against a WCAG
 * contrast floor while keeping the reference hue and chroma.
 */

import { contrast, hexToRgb, luminance, rgbToHex } from "./color.ts";
import { hexToOk, okToHex } from "./oklch.ts";

/**
 * Hex with ref's hue/chroma and L* solved so contrast vs surface >= floor.
 * Solved a hair above the floor so 8-bit quantisation still clears it.
 * Falls back to the opposite polarity if that side cannot reach the floor.
 */
export function toneOnSurface(surface: string, refHex: string, floor: number, epsilon = 0.03): string {
	const ref = hexToOk(refHex);
	const sL = hexToOk(surface).L;
	const up = luminance(refHex) > luminance(surface);
	const trySide = (dirUp: boolean): string | null => {
		let near = sL;
		let far = dirUp ? 1 : 0;
		const maxContrast = contrast(okToHex(far, ref.C, ref.H), surface);
		if (maxContrast < floor) return null;
		const target = Math.min(floor + epsilon, maxContrast);
		for (let i = 0; i < 40; i++) {
			const mid = (near + far) / 2;
			if (contrast(okToHex(mid, ref.C, ref.H), surface) >= target) far = mid;
			else near = mid;
		}
		return okToHex(far, ref.C, ref.H);
	};
	return trySide(up) ?? trySide(!up) ?? okToHex(sL, ref.C, ref.H);
}

/** Blend hex a toward hex b by ratio (0 = a, 1 = b). */
export function mixHex(a: string, b: string, ratio: number): string {
	const [ar, ag, ab] = hexToRgb(a);
	const [br, bg, bb] = hexToRgb(b);
	const mix = (x: number, y: number) => Math.round(x + (y - x) * ratio);
	return rgbToHex(mix(ar, br), mix(ag, bg), mix(ab, bb));
}

/** Append an alpha channel: translucent wash (find/peek matches etc.). */
export function withAlpha(hex: string, alpha: number): string {
	return `${hex}${Math.round(alpha * 255)
		.toString(16)
		.padStart(2, "0")
		.toUpperCase()}`;
}

/** Alpha fraction of a #RRGGBBAA hex (1.0 for opaque hex). */
export function alphaOf(hex: string): number {
	return hex.length === 9 ? parseInt(hex.slice(7), 16) / 255 : 1;
}

/** Composite a (possibly translucent) color over an opaque surface. */
export function blendOver(top: string, under: string): string {
	const t = hexToRgb(top);
	const u = hexToRgb(under);
	const a = alphaOf(top);
	return rgbToHex(t[0] * a + u[0] * (1 - a), t[1] * a + u[1] * (1 - a), t[2] * a + u[2] * (1 - a));
}

/** Interpolate along the OKLCH lightness axis at constant hue/chroma. */
export function okLerpLightness(fromHex: string, toL: number): string {
	const ok = hexToOk(fromHex);
	return okToHex(toL, ok.C, ok.H);
}
