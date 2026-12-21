import type { Plane } from './checkUnitPerception.types';

// Compare local structure on a 4x downsampled image. Weight textured windows
// more heavily so empty dark space cannot hide a missing toolbar or text.
export function structure(
	a: Plane,
	b: Plane,
	bounds: { w: number; h: number; dx: number },
	dyAt: (x: number, y: number) => number
) {
	const { w, h, dx } = bounds;
	const c = 0.03 ** 2 * 255 ** 2;
	let weighted = 0,
		mass = 0;
	for (let y = 0; y < h; y += 32)
		for (let x = 0; x < w; x += 32) {
			const sums = windowSums(
				a,
				b,
				{ x0: x, y0: y, w: Math.min(w, x + 32), h: Math.min(h, y + 32) },
				{ dx, dy: dyAt(x, y) }
			);
			const { count: n, left, right, aa, bb, ab } = sums;
			if (!n) continue;
			const variance = Math.max(0, (aa + bb) / n - (left ** 2 + right ** 2) / (n * n));
			const cov = ab / n - (left * right) / (n * n);
			const weight = n * (1 + Math.sqrt(variance));
			mass += weight;
			weighted += weight * Math.max(0, Math.min(1, (2 * cov + c) / (variance + c)));
		}
	return mass ? weighted / mass : 0;
}

function windowSums(
	a: Plane,
	b: Plane,
	win: { x0: number; y0: number; w: number; h: number },
	offset: { dx: number; dy: number }
) {
	let left = 0,
		right = 0,
		aa = 0,
		bb = 0,
		ab = 0,
		count = 0;
	for (let y = win.y0; y < win.h; y += 4)
		for (let x = win.x0; x < win.w; x += 4) {
			const point = block(a, b, { x0: x, y0: y, w: win.w, h: win.h }, offset);
			if (!point) continue;
			const [l, r] = point;
			left += l;
			right += r;
			aa += l * l;
			bb += r * r;
			ab += l * r;
			count++;
		}
	return { left, right, aa, bb, ab, count };
}

function block(
	a: Plane,
	b: Plane,
	win: { x0: number; y0: number; w: number; h: number },
	offset: { dx: number; dy: number }
) {
	const { x0, y0, w, h } = win;
	const { dx, dy } = offset;
	let l = 0,
		r = 0,
		n = 0;
	for (let y = y0; y < Math.min(h, y0 + 4); y++)
		for (let x = x0; x < Math.min(w, x0 + 4); x++) {
			if (x + dx < 0 || x + dx >= b.width || y + dy < 0 || y + dy >= b.height) continue;
			const i = 3 * (y * a.width + x),
				j = 3 * ((y + dy) * b.width + x + dx);
			l += a.values[i]! + 2 * a.values[i + 1]! + a.values[i + 2]!;
			r += b.values[j]! + 2 * b.values[j + 1]! + b.values[j + 2]!;
			n++;
		}
	return n ? ([l / (4 * n), r / (4 * n)] as const) : undefined;
}
