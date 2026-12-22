import type { PNG } from 'pngjs';
import type { MeasuredBox, MeasuredBoxDelta } from './existingUiDiagnostics.types';

function isContentPixel(png: PNG, x: number, y: number, bg: [number, number, number]): boolean {
	const o = (y * png.width + x) * 4;
	const alpha = png.data[o + 3] ?? 255;
	if (alpha <= 16) return false;
	const delta =
		Math.abs((png.data[o] ?? 0) - bg[0]) +
		Math.abs((png.data[o + 1] ?? 0) - bg[1]) +
		Math.abs((png.data[o + 2] ?? 0) - bg[2]);
	return delta > 36;
}

function foregroundBox(png: PNG): MeasuredBox {
	const bg: [number, number, number] = [png.data[0] ?? 0, png.data[1] ?? 0, png.data[2] ?? 0];
	let minX = png.width;
	let minY = png.height;
	let maxX = -1;
	let maxY = -1;
	const step = Math.max(1, Math.floor(Math.min(png.width, png.height) / 300));
	for (let y = 0; y < png.height; y += step) {
		for (let x = 0; x < png.width; x += step) {
			if (!isContentPixel(png, x, y, bg)) continue;
			minX = Math.min(minX, x);
			minY = Math.min(minY, y);
			maxX = Math.max(maxX, x);
			maxY = Math.max(maxY, y);
		}
	}
	if (maxX < minX || maxY < minY) return { x: 0, y: 0, width: png.width, height: png.height };
	return { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 };
}

export function computeImageBoxDeltas(refPng: PNG, actPng: PNG): MeasuredBoxDelta[] {
	const deltas: MeasuredBoxDelta[] = [];
	const expSize: MeasuredBox = { x: 0, y: 0, width: refPng.width, height: refPng.height };
	const actSize: MeasuredBox = { x: 0, y: 0, width: actPng.width, height: actPng.height };
	if (expSize.width !== actSize.width || expSize.height !== actSize.height) {
		deltas.push({
			label: 'crop-frame',
			expected: expSize,
			actual: actSize,
			dx: 0,
			dy: 0,
			dw: actSize.width - expSize.width,
			dh: actSize.height - expSize.height
		});
	}
	const refContent = foregroundBox(refPng);
	const actContent = foregroundBox(actPng);
	deltas.push({
		label: 'content-bounds',
		expected: refContent,
		actual: actContent,
		dx: actContent.x - refContent.x,
		dy: actContent.y - refContent.y,
		dw: actContent.width - refContent.width,
		dh: actContent.height - refContent.height
	});
	return deltas;
}
