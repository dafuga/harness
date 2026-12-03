// @harness-uid u_kw7hf3onif
import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { rectUnion } from './designCropCandidates';
import type { CropRect as Rect } from './designCropCandidates.types';
export type Box = { left: number; top: number; right: number; bottom: number };
export type DesignPicture = {
	name: string;
	file: string;
	sha256: string;
	bytes: Buffer;
	width: number;
	height: number;
	x: number;
	y: number;
};
/** A crop whose shorter side has fewer pixels than this is enlarged for the reviewer. */
const reviewShortSide = 128;
/** The most a small crop is enlarged, and the longest side its enlarged picture may have. */
const reviewMostEnlarged = 8;
const reviewLongSide = 800;
/** The most pixels a reviewer's picture has: a larger crop, such as a whole page, is reduced to it. */
const reviewMostPixels = 600_000;
/** The bytes the pictures of one call may take together, well inside what one model request may carry. */
const reviewCallBytes = 1024 * 1024;
/**
 * The scale of a crop in the reviewer's picture: a whole number when a small crop is enlarged, 1 when
 * it is shown as drawn, and less only for a crop of more pixels than a picture may have.
 */
export function reviewScale(width: number, height: number) {
	const wanted = Math.ceil(reviewShortSide / Math.max(1, Math.min(width, height)));
	const room = Math.floor(reviewLongSide / Math.max(1, width, height));
	const enlarged = Math.max(1, Math.min(wanted, reviewMostEnlarged, room));
	return Math.min(enlarged, Math.sqrt(reviewMostPixels / Math.max(1, width * height)));
}
/** Tells the reviewer what the enlarged mark on a row means, with one row's factor as the example. */
export const enlargedNote = (n: number) =>
	`Small crops are sent magnified so they can be read, and their row says by how much: a row with enlarged ${n} shows its crop at ${n} times its design size, each design pixel drawn as a block of ${n} by ${n} pixels. Judge what the picture holds as the part at its design size: blocky edges are no fault, and a small part that is whole is not clipped or empty.`;
export async function savePicture(dir: string, file: string, name: string, bytes: Buffer) {
	await writeFile(join(dir, file), bytes);
	return {
		name,
		file,
		bytes,
		sha256: createHash('sha256').update(bytes).digest('hex'),
		width: bytes.readUInt32BE(16),
		height: bytes.readUInt32BE(20),
		x: 0,
		y: 0
	};
}
export async function replaceCrop(
	page: Page,
	board: DesignPicture,
	part: { boxes: Rect[]; name: string; file: string },
	run: string
) {
	// Separate boxes keep their places; what lay between them is left plain.
	const rect = rectUnion(part.boxes);
	const { bytes } = await imageTransform(page, board.bytes, { ...rect, boxes: part.boxes }, 0);
	return { ...(await savePicture(run, part.file, part.name, bytes)), x: rect.x, y: rect.y };
}
export async function modelPictures(
	page: Page,
	pictures: DesignPicture[],
	run: string,
	prefix: string
) {
	const inputs = [];
	for (const [i, p] of pictures.entries()) {
		const file = prefix + '-' + i + '.jpg';
		// The saved crop stays as drawn: only this copy for the reviewer is enlarged or reduced.
		// Its size follows its own pixels, never how many pictures share the call.
		const { bytes, scale } = await imageTransform(
			page,
			p.bytes,
			{ x: 0, y: 0, width: p.width, height: p.height, enlarge: reviewScale(p.width, p.height) },
			Math.floor(reviewCallBytes / pictures.length)
		);
		await writeFile(join(run, file), bytes);
		inputs.push({ name: p.name, file, bytes, enlarged: scale > 1 ? scale : undefined });
	}
	return inputs;
}
async function imageTransform(
	page: Page,
	input: Buffer,
	{ boxes = [], enlarge = 1, ...rect }: Rect & { boxes?: Rect[]; enlarge?: number },
	limit: number
) {
	if (!boxes.length) boxes = [rect];
	const encoded = await page.evaluate(
		async ({ src, rect, limit, boxes, enlarge }) => {
			const img = new globalThis.Image();
			img.src = 'data:image/png;base64,' + src;
			await img.decode();
			const canvas = globalThis.document.createElement('canvas');
			let scale = enlarge;
			for (;;) {
				canvas.width = Math.max(1, Math.round(rect.width * scale));
				canvas.height = Math.max(1, Math.round(rect.height * scale));
				const ctx = canvas.getContext('2d')!;
				// Enlarged pixels stay sharp blocks instead of being blurred into each other.
				ctx.imageSmoothingEnabled = scale <= 1;
				ctx.fillStyle = 'white';
				ctx.fillRect(0, 0, canvas.width, canvas.height);
				for (const b of boxes) {
					const at = [b.x - rect.x, b.y - rect.y, b.width, b.height].map((v) => v * scale);
					ctx.drawImage(img, b.x, b.y, b.width, b.height, at[0], at[1], at[2], at[3]);
				}
				const data = canvas.toDataURL(limit ? 'image/jpeg' : 'image/png', 0.78).split(',')[1];
				if (!limit || data.length * 0.75 <= limit || (canvas.width === 1 && canvas.height === 1))
					return { data, scale };
				// Too many bytes: an enlarged picture drops one whole step at a time, then shrinks as before.
				scale = scale > 1 ? scale - 1 : scale * 0.8;
			}
		},
		{ src: input.toString('base64'), rect, limit, boxes, enlarge }
	);
	return { bytes: Buffer.from(encoded.data, 'base64'), scale: encoded.scale };
}
