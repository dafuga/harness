// @harness-uid u_kw7hf3onif
import type { Browser } from '@playwright/test';
import type { ArtboardSize } from '../../../../packages/reports/src/utils/planning-collaboration/designCanvas.types';
import type { Fill, FillGaps, PictureFills } from './designReferenceFills.types';

/** A region is about this many pixels wide and high: a few cards, not a whole screen. */
const regionPx = 180;
/** Colours this close on every channel count as the same fill. */
const near = 12;
const regionShare = 0.05,
	keptShare = 0.35,
	addedShare = 0.1,
	missingRegions = 0.1;

/** Count the flat colours of a picture, scaled to `size`, per grid region and overall. */
export async function pictureFills(browser: Browser, picture: Buffer, size: ArtboardSize) {
	const page = await browser.newPage();
	try {
		const grid = {
			...size,
			cols: Math.max(1, Math.round(size.width / regionPx)),
			rows: Math.max(1, Math.round(size.height / regionPx))
		};
		const counted = await page.evaluate(
			async ({ src, width, height, cols, rows }) => {
				const image = new globalThis.Image();
				image.src = 'data:image/png;base64,' + src;
				await image.decode();
				const canvas = new globalThis.OffscreenCanvas(width, height).getContext('2d')!;
				canvas.drawImage(image, 0, 0, width, height);
				const data = canvas.getImageData(0, 0, width, height).data;
				const maps = Array.from({ length: cols * rows + 1 }, () => new Map<number, number>());
				for (let y = 0; y < height; y++) {
					const row = Math.min(rows - 1, Math.floor((y * rows) / height)) * cols;
					for (let x = 0; x < width; x++) {
						const i = (y * width + x) * 4;
						const key = (data[i] << 16) | (data[i + 1] << 8) | data[i + 2];
						const region = maps[row + Math.min(cols - 1, Math.floor((x * cols) / width))];
						region.set(key, (region.get(key) ?? 0) + 1);
						maps[cols * rows].set(key, (maps[cols * rows].get(key) ?? 0) + 1);
					}
				}
				// Scattered edge pixels are not fills; a colour is kept from 0.3% of its area.
				const kept = (map: Map<number, number>, area: number) =>
					[...map].filter(([, pixels]) => pixels >= area * 0.003);
				const area = (width * height) / (cols * rows);
				return maps.map((map, i) => kept(map, i < cols * rows ? area : width * height));
			},
			{ src: picture.toString('base64'), ...grid }
		);
		const fills: PictureFills = {
			cols: grid.cols,
			rows: grid.rows,
			pixels: size.width * size.height,
			regions: counted.slice(0, -1),
			whole: counted.at(-1) ?? []
		};
		return fills;
	} finally {
		await page.close();
	}
}

const channels = (colour: number) => [colour >> 16, (colour >> 8) & 255, colour & 255];
/** Whether two colours count as the same fill. @pure */
export const alikeFill = (one: number, other: number): boolean =>
	channels(one).every((value, i) => Math.abs(value - channels(other)[i]) <= near);
const covered = (fills: Fill[][], colour: number) =>
	fills.flat().reduce((sum, [fill, pixels]) => sum + (alikeFill(fill, colour) ? pixels : 0), 0);
export const rgb = (colour: number) => 'rgb(' + channels(colour).join(',') + ')';

/**
 * Compare a drawing with its reference region by region. A reference fill of a region must be in
 * the drawing in that region or one beside it, so a card a little moved still counts.
 * @pure
 */
export function fillGaps(drawn: PictureFills, wanted: PictureFills): FillGaps {
	const { cols, rows } = wanted;
	const area = wanted.pixels / (cols * rows);
	const missing: FillGaps['missing'] = [];
	wanted.regions.forEach((fills, at) => {
		const [col, row] = [at % cols, Math.floor(at / cols)];
		const around = drawn.regions.filter(
			(_, i) => Math.abs((i % cols) - col) <= 1 && Math.abs(Math.floor(i / cols) - row) <= 1
		);
		for (const [fill, pixels] of fills)
			if (pixels >= area * regionShare && covered(around, fill) < pixels * keptShare)
				missing.push({ col, row, fill });
	});
	const added = drawn.whole
		.filter(([, pixels]) => pixels >= drawn.pixels * addedShare)
		.map(([fill, pixels]) => ({
			fill,
			share: pixels / drawn.pixels,
			wanted: covered([wanted.whole], fill) / wanted.pixels
		}))
		.filter(({ share, wanted }) => wanted < share * keptShare);
	return { regions: cols * rows, missing, added };
}

/** What the next rung must correct, if the fills differ in more than a few regions. @pure */
export function fillFailure(gaps: FillGaps, cols: number): string | undefined {
	const places = new Set(gaps.missing.map(({ col, row }) => row * cols + col));
	if (places.size > gaps.regions * missingRegions) {
		const counts = new Map<number, number>();
		for (const { fill } of gaps.missing) counts.set(fill, (counts.get(fill) ?? 0) + 1);
		const [fill] = [...counts].sort((a, b) => b[1] - a[1])[0];
		const first = gaps.missing.find((gap) => gap.fill === fill)!;
		return (
			"the drawing lacks the reference's fill " +
			rgb(fill) +
			(' in ' + counts.get(fill) + ' of ' + gaps.regions + ' regions, first in column ') +
			(first.col + 1 + ', row ' + (first.row + 1)) +
			': give each surface the colour the reference has there.'
		);
	}
	const [most] = [...gaps.added].sort((a, b) => b.share - a.share);
	const percent = (share: number) => Math.round(share * 100) + '%';
	return most
		? rgb(most.fill) +
				(' fills ' + percent(most.share) + ' of the drawing but ' + percent(most.wanted)) +
				" of the reference: use the reference's surface colours."
		: undefined;
}

/** The reference's largest fills with their share, for the drawing request. @pure */
export function largestFills(wanted: PictureFills, least = 0.03) {
	return wanted.whole
		.filter(([, pixels]) => pixels >= wanted.pixels * least)
		.sort((a, b) => b[1] - a[1])
		.map(([fill, pixels]) => rgb(fill) + ' ' + Math.round((100 * pixels) / wanted.pixels) + '%');
}
