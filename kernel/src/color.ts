/**
 * kernel/color.ts — sRGB primitives.
 *
 * Hex (#RRGGBB) in, luminance/WCAG contrast out. This is the *measurement*
 * layer: the editor gates are defined in WCAG relative luminance, so every
 * contrast number the verifier reports comes from here. No design decisions
 * are made in this space.
 */

/** Parse RGB channels from #RRGGBB or #RRGGBBAA. */
export function hexToRgb(hex: string): [number, number, number] {
	const m = /^#([0-9a-fA-F]{6})(?:[0-9a-fA-F]{2})?$/u.exec(hex);
	const body = m?.[1];
	if (!body) throw new Error(`not a #RRGGBB(AA) hex: ${hex}`);
	const v = parseInt(body, 16);
	return [(v >> 16) & 0xff, (v >> 8) & 0xff, v & 0xff];
}

/** sRGB EOTF (inverse companding): encoded 0..255 channel -> linear 0..1. */
function linearChannel(c: number): number {
	const v = c / 255;
	return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
}

export function linearSrgb(hex: string): [number, number, number] {
	const [r, g, b] = hexToRgb(hex);
	return [linearChannel(r), linearChannel(g), linearChannel(b)];
}

/** WCAG 2.x relative luminance. */
export function luminance(hex: string): number {
	const [r, g, b] = linearSrgb(hex);
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG 2.x contrast ratio, 1..21. Order-independent. */
export function contrast(a: string, b: string): number {
	const la = luminance(a);
	const lb = luminance(b);
	const [hi, lo] = la >= lb ? [la, lb] : [lb, la];
	return (hi + 0.05) / (lo + 0.05);
}

function hexByte(v: number): string {
	return Math.max(0, Math.min(255, Math.round(v)))
		.toString(16)
		.padStart(2, "0")
		.toUpperCase();
}

export function rgbToHex(r: number, g: number, b: number): string {
	return `#${hexByte(r)}${hexByte(g)}${hexByte(b)}`;
}

/** Linear 0..1 -> encoded channel. */
function encodeChannel(v: number): number {
	return v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055;
}

/** Linear sRGB 0..1 triple -> hex. Returns null if out of [0,1] gamut. */
export function hexFromLinear(r: number, g: number, b: number): string | null {
	if (r < -0.0015 || r > 1.0015 || g < -0.0015 || g > 1.0015 || b < -0.0015 || b > 1.0015) {
		return null;
	}
	return rgbToHex(
		encodeChannel(Math.max(0, Math.min(1, r))) * 255,
		encodeChannel(Math.max(0, Math.min(1, g))) * 255,
		encodeChannel(Math.max(0, Math.min(1, b))) * 255,
	);
}
