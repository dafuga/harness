// @harness-uid u_kw7hf3onif
import type { Page } from '@playwright/test';
import { loadChromium } from '../../../services/planning-collaboration/design-canvas-service/loadChromium';
/**
 * Under Bun (seen on 1.2.18), the first garbage collection after a browser was launched and
 * closed in this process makes the runtime lose a child command started in between: its exit is
 * never reported. Real builds stopped at this point with "EBADF: bad file descriptor,
 * epoll_ctl". Collect at once, before any child can start; running children are not touched.
 */
const settleRuntime = () => (globalThis as { Bun?: { gc(force: boolean): void } }).Bun?.gc(true);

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
		settleRuntime();
	}
}
