// @harness-uid u_kw7hf3onif
import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { ExpectedCliError } from '../../../core/errors';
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
export const fullBox = { left: 0, top: 0, right: 1000, bottom: 1000 };
export function assertBox(box: Box) {
	if (box.left >= box.right || box.top >= box.bottom)
		throw new ExpectedCliError('A picture selection has zero or negative size.');
}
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
export async function designCrop(
	page: Page,
	parent: DesignPicture,
	request: { box: Box; name: string; file: string },
	run: string
) {
	const { box, name, file } = request;
	assertBox(box);
	const x = Math.min(parent.width - 1, Math.floor((box.left * parent.width) / 1000)),
		y = Math.min(parent.height - 1, Math.floor((box.top * parent.height) / 1000));
	const width = Math.ceil((box.right * parent.width) / 1000) - x,
		height = Math.ceil((box.bottom * parent.height) / 1000) - y;
	const bytes = await imageTransform(page, parent.bytes, { x, y, width, height }, 0);
	return { ...(await savePicture(run, file, name, bytes)), x: parent.x + x, y: parent.y + y };
}
export async function replaceCrop(
	page: Page,
	board: DesignPicture,
	part: {
		rect: { x: number; y: number; width: number; height: number };
		name: string;
		file: string;
	},
	run: string
) {
	const bytes = await imageTransform(page, board.bytes, part.rect, 0);
	return {
		...(await savePicture(run, part.file, part.name, bytes)),
		x: part.rect.x,
		y: part.rect.y
	};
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
	rect: { x: number; y: number; width: number; height: number },
	limit: number
) {
	const encoded = await page.evaluate(
		async ({ src, rect, limit }) => {
			const img = new globalThis.Image();
			img.src = 'data:image/png;base64,' + src;
			await img.decode();
			const canvas = globalThis.document.createElement('canvas');
			let scale = 1;
			for (;;) {
				canvas.width = Math.max(1, Math.round(rect.width * scale));
				canvas.height = Math.max(1, Math.round(rect.height * scale));
				const ctx = canvas.getContext('2d')!;
				ctx.drawImage(
					img,
					rect.x,
					rect.y,
					rect.width,
					rect.height,
					0,
					0,
					canvas.width,
					canvas.height
				);
				const data = canvas.toDataURL(limit ? 'image/jpeg' : 'image/png', 0.78).split(',')[1];
				if (!limit || data.length * 0.75 <= limit || (canvas.width === 1 && canvas.height === 1))
					return data;
				scale *= 0.8;
			}
		},
		{ src: input.toString('base64'), rect, limit }
	);
	return Buffer.from(encoded, 'base64');
}
