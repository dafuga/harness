// @harness-uid u_kw7hf3onif
import { join } from 'node:path';
import type { Browser, Page } from '@playwright/test';
import { ExpectedCliError } from '../../../core/errors';
import { artboardDocument } from '../../../../packages/reports/src/utils/planning-collaboration/artboardDocument';
import type { ArtboardSize } from '../../../../packages/reports/src/utils/planning-collaboration/designCanvas.types';
import { defectFailure } from './designReferenceDefects';
import type { DrawnArtboard } from './designReferenceDrawing.types';
import { fillFailure, fillGaps, pictureFills } from './designReferenceFills';
import type { ReferenceShot } from './designReferenceFills.types';

const leastText = 40;
const grid = 32;
/** A light design drawn dark falls far below this; a drawing in the reference's colours passes. */
const leastLikeness = 0.85;

/**
 * Render a drawn artboard at its size and measure it; the picture is kept beside the step. It
 * fails when wider than its size or almost empty, when its colours or the fills of its regions
 * differ from the layout's own reference picture, when boxes stand where icons belong, or when a
 * chip touches the text beside it.
 */
export async function renderedCheck(
	browser: Browser,
	drawn: DrawnArtboard,
	shot: { size: ArtboardSize; run: string; file: string; reference?: ReferenceShot }
) {
	const { width, height } = shot.size;
	const context = await browser.newContext({
		viewport: { width, height },
		deviceScaleFactor: 1,
		colorScheme: 'light',
		javaScriptEnabled: false
	});
	try {
		await context.route('**/*', (route) => route.abort());
		const page = await context.newPage();
		await page.setContent(artboardDocument(drawn.html, 'light'), { waitUntil: 'load' });
		const picture = await page.screenshot({ path: join(shot.run, shot.file) });
		const failure =
			(await sizeFailure(page, width)) ??
			(shot.reference && (await referenceFailure(browser, picture, shot.size, shot.reference))) ??
			(await defectFailure(page));
		if (failure) throw new ExpectedCliError(failure);
	} finally {
		await context.close();
	}
}

async function sizeFailure(page: Page, width: number) {
	// The shown document clips its body, so the body holds any overflow of the page itself.
	const measured = await page.evaluate(() => {
		const { documentElement: html, body } = globalThis.document;
		return {
			wide: Math.max(html.scrollWidth, body?.scrollWidth ?? 0),
			text: (body?.innerText ?? '').trim().length
		};
	});
	if (measured.wide > width)
		return (
			'the content is ' + (measured.wide - width) + 'px wider than the ' + width + 'px artboard.'
		);
	if (measured.text < leastText)
		return 'the artboard shows almost no text (' + measured.text + ' characters).';
	return undefined;
}

/** A wrong theme first, then the fills of each region against the reference's. */
async function referenceFailure(
	browser: Browser,
	picture: Buffer,
	size: ArtboardSize,
	reference: ReferenceShot
) {
	const alike = await colourLikeness(browser, picture, reference.bytes);
	if (alike < leastLikeness)
		return (
			'the light picture is not in the colours of the reference (likeness ' +
			(alike.toFixed(2) + ', at least ' + leastLikeness) +
			'): put the light theme the reference shows on :root.'
		);
	const gaps = fillGaps(await pictureFills(browser, picture, size), reference.fills);
	return fillFailure(gaps, reference.fills.cols);
}

/**
 * How alike the colours of two pictures are, from 0 to 1: both are shrunk to one coarse grid and
 * the colour difference of each cell is averaged. It tells a wrong theme, not a wrong layout.
 */
export async function colourLikeness(browser: Browser, one: Buffer, other: Buffer) {
	const page = await browser.newPage();
	try {
		return await page.evaluate(
			async ({ pictures, grid }) => {
				const cells = async (picture: string) => {
					const image = new globalThis.Image();
					image.src = 'data:image/png;base64,' + picture;
					await image.decode();
					const canvas = new globalThis.OffscreenCanvas(grid, grid).getContext('2d')!;
					canvas.drawImage(image, 0, 0, grid, grid);
					return canvas.getImageData(0, 0, grid, grid).data;
				};
				const [a, b] = await Promise.all(pictures.map(cells));
				let apart = 0;
				for (let i = 0; i < a.length; i += 4)
					apart +=
						Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]);
				return 1 - apart / (765 * grid * grid);
			},
			{ pictures: [one.toString('base64'), other.toString('base64')], grid }
		);
	} finally {
		await page.close();
	}
}
