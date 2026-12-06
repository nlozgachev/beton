/**
 * kernel/cvd.ts — color vision deficiency simulation (Viénot 1999).
 *
 * Protanopia/deuteranopia projections used by the separation gates: an accent
 * pair that collapses under CVD is a failure even when ΔE00 is fine. Neutrals
 * are fixed points of both simulations.
 */

import { hexToRgb, linearSrgb, rgbToHex } from "./color.ts";

/** Viénot 1999 LMS as computed from linear sRGB. */
function toLms(hex: string): [number, number, number] {
	const [r, g, b] = linearSrgb(hex);
	return [
		17.8824 * r + 43.5161 * g + 4.11935 * b,
		3.45565 * r + 27.1554 * g + 3.86714 * b,
		0.0299566 * r + 0.184309 * g + 1.46709 * b,
	];
}

function encodeChannel(v: number): number {
	const c = Math.max(0, Math.min(1, v));
	return c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;
}

function fromLms(L: number, M: number, S: number): string {
	const r = 0.080944 * L - 0.130504 * M + 0.116721 * S;
	const g = -0.0102485 * L + 0.0540194 * M - 0.113615 * S;
	const b = -0.000365294 * L - 0.00412163 * M + 0.693513 * S;
	return rgbToHex(encodeChannel(r) * 255, encodeChannel(g) * 255, encodeChannel(b) * 255);
}

/** Protanopia: L' = 2.02344·M − 2.52581·S. */
export function protan(hex: string): string {
	const [, M, S] = toLms(hex);
	return fromLms(2.02344 * M - 2.52581 * S, M, S);
}

/** Deuteranopia: M' = 0.494207·L + 1.24827·S. */
export function deutan(hex: string): string {
	const [L, , S] = toLms(hex);
	return fromLms(L, 0.494207 * L + 1.24827 * S, S);
}

/** Channels of a CVD-simulated color (used by terminal gates). */
export function protanChannels(hex: string): [number, number, number] {
	return hexToRgb(protan(hex));
}
