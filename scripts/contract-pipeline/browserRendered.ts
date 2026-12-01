// @harness-uid u_h2cj5iwl23
import type { Page } from 'playwright';

/** What the page really drew when a row failed, so the next attempt selects what exists. */
export async function printRendered(page: Page) {
	const html = await page
		.locator('#contract-target')
		.innerHTML({ timeout: 1_000 })
		.catch(() => '');
	if (!html) return;
	const drawn = html.replace(/<!--.*?-->/g, '').replace(/\s+/g, ' ');
	console.log(
		'RENDERED inside #contract-target at ' +
			page.url() +
			' when the row failed:\n' +
			drawn.slice(0, 3_000)
	);
}
