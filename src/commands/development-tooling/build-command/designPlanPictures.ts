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
	const bytes = await imageTransform(page, board.bytes, { ...rect, boxes: part.boxes }, 0);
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
		const bytes = await imageTransform(
			page,
			p.bytes,
			{ x: 0, y: 0, width: p.width, height: p.height },
			Math.floor((52 * 1024) / pictures.length)
		);
		await writeFile(join(run, file), bytes);
		inputs.push({ name: p.name, file, bytes });
	}
	return inputs;
}
async function imageTransform(
	page: Page,
	input: Buffer,
	{ boxes = [], ...rect }: Rect & { boxes?: Rect[] },
	limit: number
) {
	if (!boxes.length) boxes = [rect];
	const encoded = await page.evaluate(
		async ({ src, rect, limit, boxes }) => {
			const img = new globalThis.Image();
			img.src = 'data:image/png;base64,' + src;
			await img.decode();
			const canvas = globalThis.document.createElement('canvas');
			let scale = 1;
			for (;;) {
				canvas.width = Math.max(1, Math.round(rect.width * scale));
				canvas.height = Math.max(1, Math.round(rect.height * scale));
				const ctx = canvas.getContext('2d')!;
				ctx.fillStyle = 'white';
				ctx.fillRect(0, 0, canvas.width, canvas.height);
				for (const b of boxes) {
					const at = [b.x - rect.x, b.y - rect.y, b.width, b.height].map((v) => v * scale);
					ctx.drawImage(img, b.x, b.y, b.width, b.height, at[0], at[1], at[2], at[3]);
				}
				const data = canvas.toDataURL(limit ? 'image/jpeg' : 'image/png', 0.78).split(',')[1];
				if (!limit || data.length * 0.75 <= limit || (canvas.width === 1 && canvas.height === 1))
					return data;
				scale *= 0.8;
			}
		},
		{ src: input.toString('base64'), rect, limit, boxes }
	);
	return Buffer.from(encoded, 'base64');
}
