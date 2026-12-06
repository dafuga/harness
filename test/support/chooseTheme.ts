import type { Page } from '@playwright/test';

/**
 * Picks the theme as Settings does: saved on this device, before the page loads. The computer is
 * set to the opposite scheme, so a page that still followed it would fail.
 */
export async function chooseTheme(page: Page, theme: 'light' | 'dark'): Promise<void> {
	await page.addInitScript((value) => {
		/* Sandboxed frames run this too, and they have no storage of their own. */
		if (globalThis.window === globalThis.top)
			globalThis.localStorage.setItem('harness.theme', value);
	}, theme);
	await page.emulateMedia({ colorScheme: theme === 'light' ? 'dark' : 'light' });
}
