// @harness-uid u_gdnvfil6vv
import { PNG } from 'pngjs';

function matches(a: PNG, b: PNG, pos: { x: number; y: number }, threshold: number) {
	const { x, y } = pos;
	if (x >= Math.min(a.width, b.width) || y >= Math.min(a.height, b.height)) return false;
	const i = (y * a.width + x) * 4,
		j = (y * b.width + x) * 4;
	for (let channel = 0; channel < 4; channel++)
		if (Math.abs(a.data[i + channel]! - b.data[j + channel]!) > threshold) return false;
	return true;
}

export function comparePixels(reference: Buffer, actual: Buffer, threshold = 3) {
	const a = PNG.sync.read(reference),
		b = PNG.sync.read(actual);
	const width = Math.max(a.width, b.width),
		height = Math.max(a.height, b.height);
	const diff = new PNG({ width, height });
	let different = 0,
		total = 0;
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			if ((x >= a.width || y >= a.height) && (x >= b.width || y >= b.height)) continue;
			total++;
			const same = matches(a, b, { x, y }, threshold);
			if (!same) different++;
			const k = (y * width + x) * 4;
			const grey = 18 + Math.round((b.data[(y * b.width + x) * 4] ?? 0) * 0.29);
			diff.data[k] = same ? grey : 255;
			diff.data[k + 1] = same ? grey : 94;
			diff.data[k + 2] = same ? grey : 68;
			diff.data[k + 3] = 255;
		}
	}
	return {
		different,
		total,
		match: (100 * (total - different)) / total,
		diff: different ? PNG.sync.write(diff) : undefined
	};
}
