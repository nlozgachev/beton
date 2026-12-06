/**
 * kernel/lab.ts — CIELAB/LCh, measurement-only.
 *
 * OKLCH is the construction space; CIELAB provides the *separation metric*:
 * CIEDE2000 is the gate for accent-vs-field distinguishability, carried over
 * from the shipped palettes' calibration. Never used for constructing colors.
 */

import { linearSrgb } from "./color.ts";

export interface Lab {
	L: number; // 0..100
	a: number;
	b: number;
}

const WHITE_XYZ = { X: 0.95047, Y: 1.0, Z: 1.08883 };

function f(t: number): number {
	return t > 216 / 24389 ? Math.cbrt(t) : (841 / 108) * t + 4 / 29;
}

export function hexToLab(hex: string): Lab {
	const [lr, lg, lb] = linearSrgb(hex);
	const X = 0.4124 * lr + 0.3576 * lg + 0.1805 * lb;
	const Y = 0.2126 * lr + 0.7152 * lg + 0.0722 * lb;
	const Z = 0.0193 * lr + 0.1192 * lg + 0.9505 * lb;
	const fx = f(X / WHITE_XYZ.X);
	const fy = f(Y / WHITE_XYZ.Y);
	const fz = f(Z / WHITE_XYZ.Z);
	return { L: 116 * fy - 16, a: 500 * (fx - fy), b: 200 * (fy - fz) };
}

export function labToLch(lab: Lab): { L: number; C: number; H: number } {
	const C = Math.hypot(lab.a, lab.b);
	const H = C < 1e-7 ? 0 : ((Math.atan2(lab.b, lab.a) * 180) / Math.PI + 360) % 360;
	return { L: lab.L, C, H };
}

export function hexToLch(hex: string): { L: number; C: number; H: number } {
	return labToLch(hexToLab(hex));
}

function finv(t: number): number {
	return t ** 3 > 216 / 24389 ? t ** 3 : (108 / 841) * (t - 4 / 29);
}

function encodeByte(v: number): number | null {
	if (v < -0.0015 || v > 1.0015) return null;
	const c = Math.max(0, Math.min(1, v));
	return Math.round((c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055) * 255);
}

/** LCh (L* 0-100, C*, H°) -> hex; null if out of sRGB gamut. */
export function lchToHex(L: number, C: number, H: number): string | null {
	const a = C * Math.cos((H * Math.PI) / 180);
	const b = C * Math.sin((H * Math.PI) / 180);
	const fy = (L + 16) / 116;
	const fx = fy + a / 500;
	const fz = fy - b / 200;
	const X = 0.95047 * finv(fx);
	const Y = finv(fy);
	const Z = 1.08883 * finv(fz);
	const r = 3.2406 * X - 1.5372 * Y - 0.4986 * Z;
	const g = -0.9689 * X + 1.8758 * Y + 0.0415 * Z;
	const bb = 0.0557 * X - 0.204 * Y + 1.057 * Z;
	const pr = encodeByte(r);
	const pg = encodeByte(g);
	const pb = encodeByte(bb);
	if (pr === null || pg === null || pb === null) return null;
	return `#${pr.toString(16).padStart(2, "0").toUpperCase()}${pg
		.toString(16)
		.padStart(2, "0")
		.toUpperCase()}${pb.toString(16).padStart(2, "0").toUpperCase()}`;
}

/** Maximum in-gamut C* at (L*, H°) in LCh. */
export function lchCmax(L: number, H: number): number {
	let lo = 0;
	let hi = 180;
	for (let i = 0; i < 34; i++) {
		const mid = (lo + hi) / 2;
		if (lchToHex(L, mid, H)) lo = mid;
		else hi = mid;
	}
	return lo;
}

/**
 * CIEDE2000 color difference (Sharma et al. 2005 formulation).
 * Symmetric; 0 for identical colors; ~2.3 = JND.
 */
export function deltaE00(h1: string, h2: string): number {
	const { L: L1, a: a1, b: b1 } = hexToLab(h1);
	const { L: L2, a: a2, b: b2 } = hexToLab(h2);
	const C1 = Math.hypot(a1, b1);
	const C2 = Math.hypot(a2, b2);
	const Cb = (C1 + C2) / 2;
	const G = 0.5 * (1 - Math.sqrt(Cb ** 7 / (Cb ** 7 + 25 ** 7)));
	const a1p = (1 + G) * a1;
	const a2p = (1 + G) * a2;
	const C1p = Math.hypot(a1p, b1);
	const C2p = Math.hypot(a2p, b2);
	const h1p = Math.atan2(b1, a1p) * (180 / Math.PI);
	const h2p = Math.atan2(b2, a2p) * (180 / Math.PI);
	const dLp = L2 - L1;
	const dCp = C2p - C1p;
	let dhp: number;
	if (C1p * C2p === 0) dhp = 0;
	else if (Math.abs(h2p - h1p) <= 180) dhp = h2p - h1p;
	else if (h2p - h1p > 180) dhp = h2p - h1p - 360;
	else dhp = h2p - h1p + 360;
	const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin((dhp / 2) * (Math.PI / 180));
	const Lbp = (L1 + L2) / 2;
	const Cbp = (C1p + C2p) / 2;
	let hbp: number;
	if (C1p * C2p === 0) hbp = h1p + h2p;
	else if (Math.abs(h1p - h2p) <= 180) hbp = (h1p + h2p) / 2;
	else if (h1p + h2p < 360) hbp = (h1p + h2p + 360) / 2;
	else hbp = (h1p + h2p - 360) / 2;
	const T =
		1 -
		0.17 * Math.cos((hbp - 30) * (Math.PI / 180)) +
		0.24 * Math.cos(2 * hbp * (Math.PI / 180)) +
		0.32 * Math.cos((3 * hbp + 6) * (Math.PI / 180)) -
		0.2 * Math.cos((4 * hbp - 63) * (Math.PI / 180));
	const dth = 30 * Math.exp(-(((hbp - 275) / 25) ** 2));
	const Rc = 2 * Math.sqrt(Cbp ** 7 / (Cbp ** 7 + 25 ** 7));
	const Sl = 1 + (0.015 * (Lbp - 50) ** 2) / Math.sqrt(20 + (Lbp - 50) ** 2);
	const Sc = 1 + 0.045 * Cbp;
	const Sh = 1 + 0.015 * Cbp * T;
	const Rt = -Math.sin(2 * dth * (Math.PI / 180)) * Rc;
	return Math.sqrt((dLp / Sl) ** 2 + (dCp / Sc) ** 2 + (dHp / Sh) ** 2 + Rt * (dCp / Sc) * (dHp / Sh));
}
