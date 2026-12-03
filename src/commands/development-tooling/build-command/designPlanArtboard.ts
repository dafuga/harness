// @harness-uid u_kw7hf3onif
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { loadChromium } from '../../../services/planning-collaboration/design-canvas-service/loadChromium';
export async function inspectPlanBoard<T>(
	root: string,
	html: string,
	run: (page: Page) => Promise<T>
) {
	const browser = await (await loadChromium(root)).launch();
	try {
		const context = await browser.newContext({
			viewport: { width: 1440, height: 900 },
			javaScriptEnabled: false,
			serviceWorkers: 'block'
		});
		await context.route('**/*', (route) => route.abort());
		const page = await context.newPage();
		await page.setContent(html, { waitUntil: 'load' });
		return await run(page);
	} finally {
		await browser.close();
	}
}
/** Shows one artboard at the size it declares (or desktop 1440x900), waits for fonts, and returns the viewport. */
export async function showArtboard(
	page: Page,
	html: string
): Promise<{ width: number; height: number }> {
	await page.setContent(html, { waitUntil: 'load' });
	const size = await page
		.locator('meta[name="artboard-size"]')
		.first()
		.getAttribute('content', { timeout: 1000 })
		.catch(() => null);
	const bounds = /^(\d{2,4})x(\d{2,4})$/i.exec(size ?? '');
	const viewport = bounds
		? { width: Number(bounds[1]), height: Number(bounds[2]) }
		: { width: 1440, height: 900 };
	await page.setViewportSize(viewport);
	await page.evaluate(() => globalThis.document.fonts.ready);
	return viewport;
}
/** Writes the exact rendered primary artboard HTML, viewport metadata, and element boxes for the part tester. */
export async function saveRenderedArtboard(
	run: string,
	source: { path: string; blob: string },
	primary: {
		html: string;
		viewport: { width: number; height: number };
		elements: unknown;
		picture: { file: string };
	}
) {
	const meta = {
		html: 'artboard-0.html',
		image: primary.picture.file,
		sourcePath: source.path,
		blob: source.blob,
		viewport: primary.viewport,
		elementIdScheme: 'body-document-order'
	};
	await writeFile(join(run, 'artboard-0.html'), primary.html);
	await writeFile(join(run, 'artboard-render.json'), JSON.stringify(meta, null, 2) + '\n');
	await writeFile(join(run, 'elements.json'), JSON.stringify(primary.elements, null, 2) + '\n');
}
