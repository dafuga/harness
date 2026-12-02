// @harness-uid u_kw7hf3onif
import type { Page } from '@playwright/test';
import type { DesignPicture } from './designPlanPictures';
export async function hasVisibleDetail(page: Page, picture: DesignPicture) {
	if (picture.width < 6 || picture.height < 6) return false;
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
