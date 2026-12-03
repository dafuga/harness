// @harness-uid u_kw7hf3onif
import type { Browser, Page } from '@playwright/test';
import type { ArtboardSize } from '../../../../packages/reports/src/utils/planning-collaboration/designCanvas.types';
import type { Box, ChangedRegion } from './designChange.types';
import type { DiffShot } from './designChangePicture.types';

/** A panel of the old | new picture is at most this wide, so three fit one review screen. */
const panelWidth = 720;
/** Channels this far apart count as a different pixel. */
const apart = 12;

/** A picture of the open artboard with every region painted one flat grey. */
export async function maskedShot(page: Page, regions: Box[]): Promise<Buffer> {
	await page.evaluate((boxes) => {
		const layer = globalThis.document.createElement('div');
		layer.id = 'harness-change-mask';
		for (const { x, y, width, height } of boxes) {
			const cover = globalThis.document.createElement('div');
			cover.style.cssText = `position:fixed;z-index:2147483647;background:rgb(128,128,128);left:${x}px;top:${y}px;width:${width}px;height:${height}px`;
			layer.append(cover);
		}
		globalThis.document.body.append(layer);
	}, regions);
	try {
		return await page.screenshot();
	} finally {
		await page.evaluate(() => globalThis.document.getElementById('harness-change-mask')?.remove());
	}
}

/** The box around every pixel two pictures of one size draw differently, if any. */
export async function pixelRegion(
	browser: Browser,
	pictures: [Buffer, Buffer],
	size: ArtboardSize
): Promise<Box | undefined> {
	const page = await browser.newPage();
	try {
		return await page.evaluate(
			async ({ sources, width, height, apart }) => {
				const pixels = async (source: string) => {
					const image = new globalThis.Image();
					image.src = 'data:image/png;base64,' + source;
					await image.decode();
					const canvas = new globalThis.OffscreenCanvas(width, height).getContext('2d')!;
					canvas.drawImage(image, 0, 0, width, height);
					return canvas.getImageData(0, 0, width, height).data;
				};
				const [a, b] = await Promise.all(sources.map(pixels));
				let [left, top, right, bottom] = [width, height, -1, -1];
				for (let i = 0; i < a.length; i += 4) {
					const differs = [0, 1, 2].some((c) => Math.abs(a[i + c] - b[i + c]) > apart);
					if (!differs) continue;
					const x = (i / 4) % width;
					const y = Math.floor(i / 4 / width);
					[left, top] = [Math.min(left, x), Math.min(top, y)];
					[right, bottom] = [Math.max(right, x), Math.max(bottom, y)];
				}
				return right < 0
					? undefined
					: { x: left, y: top, width: right - left + 1, height: bottom - top + 1 };
			},
			{ sources: pictures.map((p) => p.toString('base64')), ...size, apart }
		);
	} finally {
		await page.close();
	}
}

/** An outline a few pixels clear of the region it marks, so it does not cover what changed. */
function outline(region: ChangedRegion, scale: number) {
	const clear = 4;
	const [left, top] = [region.x * scale - clear, region.y * scale - clear];
	const [width, height] = [region.width * scale + 2 * clear, region.height * scale + 2 * clear];
	const line = region.kind === 'removed' ? 'dashed' : 'solid';
	return `<i style="left:${left}px;top:${top}px;width:${width}px;height:${height}px;border-style:${line}"></i>`;
}

/**
 * One picture for the review: the approved artboard, the changed one, and the changed one with
 * its changed regions outlined. A removed part is outlined dashed where it was.
 */
export async function diffPicture(browser: Browser, shot: DiffShot): Promise<Buffer> {
	const scale = Math.min(1, panelWidth / shot.size.width);
	const [width, height] = [shot.size.width * scale, shot.size.height * scale];
	const image = (bytes: Buffer) =>
		`<img width="${width}" height="${height}" src="data:image/png;base64,${bytes.toString('base64')}">`;
	const mock = shot.mock ? ' · MOCK' : '';
	const panel = (title: string, picture: Buffer, marks = '') =>
		`<figure><figcaption>${title}${mock}</figcaption><div>${image(picture)}${marks}</div></figure>`;
	const marks = shot.regions.map((region) => outline(region, scale)).join('');
	const page = await browser.newPage({ viewport: { width: 3 * width + 64, height: height + 64 } });
	try {
		await page.setContent(
			'<style>body{margin:0;padding:16px;display:flex;gap:16px;background:white;font:14px sans-serif}' +
				'figure{margin:0}figcaption{height:24px}div{position:relative;line-height:0}' +
				'i{position:absolute;box-sizing:border-box;border:3px solid rgb(214,40,40)}</style>' +
				panel('Approved', shot.old) +
				panel('Changed', shot.drawn) +
				panel('Changed regions', shot.drawn, marks)
		);
		return await page.screenshot({ fullPage: true });
	} finally {
		await page.close();
	}
}
