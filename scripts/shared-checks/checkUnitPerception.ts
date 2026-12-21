import type { PNG } from 'pngjs';
import type { Plane } from './checkUnitPerception.types';
import { structure } from './checkUnitPerceptionStructure';

// Keep geometry and raw pixels untouched for regression evidence. Only the design score
// composites transparency and compensates for small neutral surface lighting changes.
function surface(image: PNG) {
	const count = new Uint32Array(256);
	const stride = Math.max(1, Math.floor((image.width * image.height) / 16384));
	let mode = 0,
		samples = 0;
	for (let i = 0; i < image.data.length; i += stride * 4) {
		const r = image.data[i]!,
			g = image.data[i + 1]!,
			b = image.data[i + 2]!;
		samples++;
		if (image.data[i + 3] !== 255 || Math.max(r, g, b) - Math.min(r, g, b) > 8) continue;
		const l = Math.round((r + 2 * g + b) / 4);
		count[l] = count[l]! + 1;
		if (count[l]! > count[mode]!) mode = l;
	}
	return count[mode]! >= samples * 0.1 ? mode : undefined;
}
function pixels(image: PNG, shift: number) {
	const values = new Float32Array(image.width * image.height * 3);
	for (let i = 0, j = 0; i < image.data.length; i += 4) {
		const alpha = image.data[i + 3]! / 255;
		for (let c = 0; c < 3; c++) {
			const value = image.data[i + c]!;
			const offset = shift * (1 - Math.min(1, Math.abs(value - 128) / 128) * 0.3);
			values[j++] = Math.min(255, Math.max(0, value + offset)) * alpha + 128 * (1 - alpha);
		}
	}
	return { values, width: image.width, height: image.height };
}
function delta(
	a: Plane,
	b: Plane,
	pos: { x: number; y: number },
	offset: { dx: number; dy: number }
) {
	const { x, y } = pos;
	const { dx, dy } = offset;
	const i = 3 * (y * a.width + x),
		j = 3 * ((y + dy) * b.width + x + dx);
	const dr = a.values[i]! - b.values[j]!,
		dg = a.values[i + 1]! - b.values[j + 1]!,
		db = a.values[i + 2]! - b.values[j + 2]!;
	const distance = Math.sqrt(0.2126 * dr * dr + 0.7152 * dg * dg + 0.0722 * db * db);
	return Math.max(0, distance - 5) / 250;
}
function alignment(a: Plane, b: Plane, w: number, h: number) {
	const radius = Math.min(3, Math.floor(Math.min(w, h) / 10));
	const step = Math.max(1, Math.floor(Math.sqrt((w * h) / 8192)));
	let best = Infinity,
		offsetX = 0,
		offsetY = 0;
	for (let dy = -radius; dy <= radius; dy++)
		for (let dx = -radius; dx <= radius; dx++) {
			let error = 0;
			for (let y = radius; y < h - radius; y += step)
				for (let x = radius; x < w - radius; x += step) error += delta(a, b, { x, y }, { dx, dy });
			const weighted = error + 0.001 * (Math.abs(dx) + Math.abs(dy));
			if (weighted < best) {
				best = weighted;
				offsetX = dx;
				offsetY = dy;
			}
		}
	return { offsetX, offsetY };
}
// Find one translation per horizontal band and column. Sample neighboring rows too
// so a blank split between two lines cannot independently chase a different line.
function bandOffsets(
	a: Plane,
	b: Plane,
	bounds: { w: number; h: number; x0: number; x1: number },
	offset: { dx: number; dy: number }
) {
	const { w, h, x0, x1 } = bounds;
	const { dx, dy } = offset;
	const offsets = new Int8Array(Math.ceil(h / 32)).fill(dy);
	if (w < 128 || h < 192) return offsets;
	const stride = Math.max(1, Math.floor(w / 180));
	for (let i = 0; i < offsets.length; i++) {
		const start = Math.max(0, i * 32 - 8),
			end = Math.min(h, i * 32 + 40);
		let best = Infinity;
		for (let d = Math.max(-20, -start); d <= Math.min(20, h - end); d++) {
			let loss = 0;
			for (let y = start; y < end; y += 2)
				for (let x = Math.max(x0, -dx); x < Math.min(x1, w - dx); x += stride)
					loss += delta(a, b, { x, y }, { dx, dy: d });
			const cost = (loss * stride * 2) / ((x1 - x0) * (end - start)) + 0.00008 * Math.abs(d);
			if (cost < best) {
				best = cost;
				offsets[i] = d;
			}
		}
	}
	return offsets;
}
export function perception(reference: PNG, actual: PNG, layout = false) {
	const bgA = surface(reference),
		bgB = surface(actual);
	const shift = bgA !== undefined && bgB !== undefined && Math.abs(bgA - bgB) <= 20 ? bgA - bgB : 0;
	const a = pixels(reference, 0),
		b = pixels(actual, shift);
	const w = Math.min(a.width, b.width),
		h = Math.min(a.height, b.height);
	const { offsetX, offsetY } = alignment(a, b, w, h);
	const span = w >= 640 ? 192 : w;
	const columns = Array.from({ length: Math.ceil(w / span) }, (_, i) =>
		bandOffsets(
			a,
			b,
			{ w, h, x0: i * span, x1: Math.min(w, (i + 1) * span) },
			{ dx: offsetX, dy: offsetY }
		)
	);
	const dyAt = (x: number, y: number) => columns[Math.floor(x / span)]![y >> 5]!;
	let error = 0,
		exact = 0,
		aligned = 0;
	for (let y = 0; y < h; y++)
		for (let x = 0; x < w; x++) {
			if (
				reference.data.readUInt32BE(4 * (y * a.width + x)) ===
				actual.data.readUInt32BE(4 * (y * b.width + x))
			)
				exact++;
			const dy = dyAt(x, y);
			if (x + offsetX < 0 || x + offsetX >= b.width || y + dy < 0 || y + dy >= b.height) continue;
			error += delta(a, b, { x, y }, { dx: offsetX, dy });
			aligned++;
		}
	const union = a.width * a.height + b.width * b.height - w * h;
	// Only AppShell crops use transparency to represent the empty content slot.
	// Count the union of visible pixels, so missing or displaced chrome still costs.
	const blank = layout ? transparentOverlap(reference, actual, w, h) : 0;
	const visible = Math.max(1, union - blank);
	const bands = columns.flatMap((col) => Array.from(col));
	const motion = bands.reduce((sum, d) => sum + Math.max(0, Math.abs(d) - 3), 0) / bands.length;
	const coverage = ((w * h) / union) * (1 - motion / h);
	return {
		exactMatch: (100 * (exact - blank)) / visible,
		perceptualMatch:
			blank === union
				? 0
				: 50 *
					coverage *
					(1 -
						Math.min(1, error / Math.max(1, aligned - blank)) +
						structure(a, b, { w, h, dx: offsetX }, dyAt)),
		offsetX,
		offsetY,
		backgroundShift: shift
	};
}

function transparentOverlap(a: PNG, b: PNG, w: number, h: number) {
	let blank = 0;
	for (let y = 0; y < h; y++)
		for (let x = 0; x < w; x++)
			if (!a.data[(y * a.width + x) * 4 + 3] && !b.data[(y * b.width + x) * 4 + 3]) blank++;
	return blank;
}
