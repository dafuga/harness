import { comparisonCss } from '../../planning-collaboration/design-command/prototypeComparisonMode';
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
		await page.addStyleTag({ content: comparisonCss });
		return await run(page);
	} finally {
		await browser.close();
	}
}
