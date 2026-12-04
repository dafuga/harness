// @harness-uid u_kw7hf3onif
import type { Page } from '@playwright/test';
import type { CropRect } from './designCropCandidates.types';
import type { DifferingCells } from './planChange.types';

/* global createImageBitmap */

/** The side of one compared square in pixels, and how many squares apart two changes still join. */
const cell = 4,
	reach = 2;
/** Runs in the browser: decodes both pictures and lists the squares in which any pixel differs. */
async function differingCells([before, after, size]: [string, string, number]) {
	const pixels = async (base64: string) => {
		const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
		const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
		const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')!;
		context.drawImage(bitmap, 0, 0);
		return context.getImageData(0, 0, bitmap.width, bitmap.height);
	};
	const [a, b] = [await pixels(before), await pixels(after)];
	if (a.width !== b.width || a.height !== b.height) return null;
	const words = [new Uint32Array(a.data.buffer), new Uint32Array(b.data.buffer)];
	const differs = (left: number, top: number) => {
		for (let y = top; y < Math.min(top + size, b.height); y++)
			for (let x = left; x < Math.min(left + size, b.width); x++)
				if (words[0][y * b.width + x] !== words[1][y * b.width + x]) return true;
		return false;
	};
	const changed: [number, number][] = [];
	for (let top = 0; top < b.height; top += size)
		for (let left = 0; left < b.width; left += size)
			if (differs(left, top)) changed.push([left / size, top / size]);
	return { width: b.width, height: b.height, changed };
}
/** Takes the still ungrouped squares within reach of one square out of the open set. */
function takeNear(open: Set<string>, [x, y]: [number, number]) {
	const near: [number, number][] = [];
	for (let dy = -reach; dy <= reach; dy++)
		for (let dx = -reach; dx <= reach; dx++)
			if (open.delete(x + dx + ',' + (y + dy))) near.push([x + dx, y + dy]);
	return near;
}
/**
 * Joins changed squares that lie within reach of each other and returns the box around each group.
 * @pure
 */
export function regionsOfCells(cells: DifferingCells): CropRect[] {
	const { width, height, changed } = cells;
	const open = new Set(changed.map(([x, y]) => x + ',' + y)),
		regions: CropRect[] = [];
	for (const first of changed) {
		if (!open.delete(first.join())) continue;
		const group = [first];
		for (let i = 0; i < group.length; i++) group.push(...takeNear(open, group[i]));
		const left = Math.min(...group.map(([x]) => x)) * cell,
			top = Math.min(...group.map(([, y]) => y)) * cell;
		const right = (Math.max(...group.map(([x]) => x)) + 1) * cell,
			bottom = (Math.max(...group.map(([, y]) => y)) + 1) * cell;
		regions.push({
			x: left,
			y: top,
			width: Math.min(width, right) - left,
			height: Math.min(height, bottom) - top
		});
	}
	return regions;
}
/** True when two boxes share any pixel. @pure */
export function overlaps(a: CropRect, b: CropRect): boolean {
	return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}
/**
 * The regions of the new design picture that differ from the earlier one. A design redrawn at
 * another size counts as changed everywhere.
 */
export async function changedRegions(
	page: Page,
	before: Buffer,
	after: Buffer
): Promise<CropRect[]> {
	const input: [string, string, number] = [
		before.toString('base64'),
		after.toString('base64'),
		cell
	];
	const cells = await page.evaluate(differingCells, input);
	if (cells) return regionsOfCells(cells);
	return [{ x: 0, y: 0, width: after.readUInt32BE(16), height: after.readUInt32BE(20) }];
}
