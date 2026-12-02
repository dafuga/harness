// @harness-uid u_kw7hf3onif
import { join } from 'node:path';
import type { Browser } from '@playwright/test';
import { ExpectedCliError } from '../../../core/errors';
import { artboardDocument } from '../../../../packages/reports/src/utils/planning-collaboration/artboardDocument';
import type { ArtboardSize } from '../../../../packages/reports/src/utils/planning-collaboration/designCanvas.types';
import type { DrawnArtboard } from './designReferenceDrawing.types';

const leastText = 40;

/**
 * Render a drawn artboard at its size and measure it: the picture is kept beside the step, and an
 * artboard wider than its size or with almost nothing written on it fails.
 */
export async function renderedCheck(
	browser: Browser,
	drawn: DrawnArtboard,
	shot: { size: ArtboardSize; run: string; file: string }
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
		await page.screenshot({ path: join(shot.run, shot.file) });
		// The shown document clips its body, so the body holds any overflow of the page itself.
		const measured = await page.evaluate(() => {
			const { documentElement: html, body } = globalThis.document;
			return {
				wide: Math.max(html.scrollWidth, body?.scrollWidth ?? 0),
				text: (body?.innerText ?? '').trim().length
			};
		});
		if (measured.wide > width)
			throw new ExpectedCliError(
				'the content is ' + (measured.wide - width) + 'px wider than the ' + width + 'px artboard.'
			);
		if (measured.text < leastText)
			throw new ExpectedCliError(
				'the artboard shows almost no text (' + measured.text + ' characters).'
			);
	} finally {
		await context.close();
	}
}
