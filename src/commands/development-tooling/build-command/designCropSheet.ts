// @harness-uid u_kw7hf3onif
import type { Page } from '@playwright/test';
import type { CropRect } from './designCropCandidates';
import type { DesignPicture } from './designPlanPictures';
import { savePicture } from './designPlanPictures';
export async function alternativeSheet(
	page: Page,
	board: DesignPicture,
	rects: CropRect[],
	dest: { run: string; file: string }
) {
	const encoded = await page.evaluate(
		async ({ src, rects }) => {
			const im = new globalThis.Image();
			im.src = 'data:image/png;base64,' + src;
			await im.decode();
			const canvas = globalThis.document.createElement('canvas'),
				cols = 3,
				w = 300,
				h = 125;
			canvas.width = cols * w;
			canvas.height = Math.ceil(rects.length / cols) * h;
			const ctx = canvas.getContext('2d')!;
			ctx.fillStyle = '#fff';
			ctx.fillRect(0, 0, canvas.width, canvas.height);
			for (const [i, r] of rects.entries()) {
				const x = (i % cols) * w,
					y = Math.floor(i / cols) * h,
					scale = Math.min((w - 8) / r.width, (h - 24) / r.height, 2.5);
				ctx.strokeStyle = '#a3a3a3';
				ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);
				ctx.fillStyle = '#171717';
				ctx.font = 'bold 16px Arial';
				ctx.fillText(String(i + 1), x + 5, y + 17);
				ctx.drawImage(
					im,
					r.x,
					r.y,
					r.width,
					r.height,
					x + 4,
					y + 21,
					r.width * scale,
					r.height * scale
				);
			}
			return canvas.toDataURL('image/png').split(',')[1];
		},
		{ src: board.bytes.toString('base64'), rects }
	);
	return savePicture(dest.run, dest.file, 'Candidate pictures', Buffer.from(encoded, 'base64'));
}
export async function hasVisibleDetail(page: Page, picture: DesignPicture) {
	if (picture.width < 24 || picture.height < 12) return false;
	return page.evaluate(async (src) => {
		const im = new globalThis.Image();
		im.src = 'data:image/png;base64,' + src;
		await im.decode();
		const canvas = globalThis.document.createElement('canvas');
		canvas.width = im.width;
		canvas.height = im.height;
		const ctx = canvas.getContext('2d')!;
		ctx.drawImage(im, 0, 0);
		const { data } = ctx.getImageData(0, 0, im.width, im.height);
		const bins = new Uint32Array(4096);
		let modal = 0;
		for (let i = 0; i < data.length; i += 4) {
			const k = (data[i] >> 4) * 256 + (data[i + 1] >> 4) * 16 + (data[i + 2] >> 4);
			if (++bins[k] > bins[modal]) modal = k;
		}
		const rgb = [(modal >> 8) * 16 + 8, ((modal >> 4) & 15) * 16 + 8, (modal & 15) * 16 + 8];
		let ink = 0;
		for (let i = 0; i < data.length; i += 4)
			if (
				Math.max(
					Math.abs(data[i] - rgb[0]),
					Math.abs(data[i + 1] - rgb[1]),
					Math.abs(data[i + 2] - rgb[2])
				) > 28
			)
				ink++;
		return ink >= Math.max(10, Math.min(100, im.width * im.height * 0.006));
	}, picture.bytes.toString('base64'));
}
