// @harness-uid u_kw7hf3onif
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
/** Shows one artboard at the size it declares, or at the desktop size when it declares none. */
export async function showArtboard(page: Page, html: string): Promise<void> {
	await page.setContent(html, { waitUntil: 'load' });
	const size = await page
		.locator('meta[name="artboard-size"]')
		.first()
		.getAttribute('content', { timeout: 1000 })
		.catch(() => null);
	const bounds = /^(\d{2,4})x(\d{2,4})$/i.exec(size ?? '');
	await page.setViewportSize(
		bounds ? { width: Number(bounds[1]), height: Number(bounds[2]) } : { width: 1440, height: 900 }
	);
}
