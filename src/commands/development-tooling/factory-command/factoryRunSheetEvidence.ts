import type { PNG } from 'pngjs';
import { z } from 'zod';

// Native offsets from factoryPlanPartsSheet. The label is outside the image.
const layout = { margin: 24, header: 64, label: 52, rowGap: 72 };
const dimension = z.number().int().positive();
const size = z.object({ width: dimension, height: dimension });
const group = z.record(z.string(), z.unknown());

function invalid(): never {
	throw Object.assign(new Error('Missing or blank UI plan sheet row image.'), {
		code: 'INVALID_INPUT'
	});
}

// Ignore hidden RGB in fully transparent pixels. Measure only visible variation
// inside the crop. Neither labels nor gutters can establish image presence.
function pixel(data: Buffer, offset: number) {
	const rgba = data.readUInt32BE(offset);
	return (rgba & 255) === 0 ? 0 : rgba;
}

function hasImage(sheet: PNG, top: number, width: number, height: number) {
	const left = layout.margin;
	if (width + 2 * left > sheet.width || top + height > sheet.height) invalid();
	const first = pixel(sheet.data, 4 * (top * sheet.width + left));
	for (let y = top; y < top + height; y++) {
		const start = 4 * (y * sheet.width + left);
		for (let offset = start; offset < start + 4 * width; offset += 4) {
			if (pixel(sheet.data, offset) !== first) return true;
		}
	}
	return false;
}

// Only after verifiedSheetRows binds each ordered native rectangle to its
// checked capture. This is a presence check, never a completeness verdict.
export function assertSheetImages(sheet: PNG, rows: readonly { partId: string }[], crops: unknown) {
	const direct = group.parse(crops);
	const shared = group.parse(direct['shared components'] ?? {});
	let top = layout.header;
	if (!rows.length) invalid();
	for (const { partId } of rows) {
		const matches = [direct, shared].filter((group) => Object.hasOwn(group, partId));
		if (matches.length !== 1) invalid();
		const { width, height } = size.parse(matches[0][partId]);
		if (!hasImage(sheet, top + layout.label, width, height)) invalid();
		top += height + layout.rowGap;
	}
	if (top !== sheet.height) invalid();
}
