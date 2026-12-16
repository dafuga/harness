import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '../../../../test/support/browserTest';
import { buildHomeLiveOverview } from '../../../reports/src/lib/projects-sessions/hub-home/homeLiveOverview';
import {
	buildHomeSnapshot,
	noProviders
} from '../../../reports/src/lib/projects-sessions/hub-home/homeTrackerProjection';
import { chooseTheme } from '../../../../test/support/chooseTheme';
import { weakText } from '../../../../test/support/weakText';
import { boardClock, boardSample } from './hub-home-board-fixture';
import { hubHomeFixture } from './hub-home-fixture';
import { openTasks } from './hub-workspace-fixture';
import { linkedComputersFixture } from './linked-computers-fixture';

/** Dark is the default on every device; light is a switch on Settings that the device keeps. */
test.setTimeout(120000);

const sizes = { desktop: { width: 1440, height: 900 }, phone: { width: 390, height: 844 } };
const dark = 'rgb(13, 26, 38)';
const light = 'rgb(242, 239, 227)';

async function signedIn(page: Page, size: keyof typeof sizes) {
	await page.setViewportSize(sizes[size]);
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await hubHomeFixture(page, 'default');
	await page.clock.setFixedTime(boardClock);
	await page.route('**/api/hub-home', (route) =>
		route.fulfill({ json: { granted: false, snapshot: null } })
	);
	const sources = boardSample();
	const liveOverview = buildHomeLiveOverview(sources, boardClock);
	const answer = { ...buildHomeSnapshot(sources, noProviders, boardClock), liveOverview };
	await linkedComputersFixture(page, answer, []);
	await page.route('**/api/account/devices', (route) => route.fulfill({ json: { devices: [] } }));
}

/** The theme and page colour at the first frame that has a body: what a flash would show. */
async function recordFirstPaint(page: Page) {
	await page.addInitScript(() => {
		const seen = () => {
			if (!document.body) return void requestAnimationFrame(seen);
			const root = document.documentElement;
			(window as unknown as { firstPaint: string[] }).firstPaint = [
				root.dataset.theme ?? '',
				getComputedStyle(root).backgroundColor
			];
		};
		requestAnimationFrame(seen);
	});
}
const firstPaint = (page: Page) =>
	page.evaluate(() => (window as unknown as { firstPaint: string[] }).firstPaint);

async function shot(page: Page, name: string) {
	const directory = process.env.HARNESS_THEME_CAPTURES;
	if (!directory) return;
	mkdirSync(directory, { recursive: true });
	await page.screenshot({ path: join(directory, `${name}.png`) });
}

test('dark is the default and Settings keeps the chosen theme on this device', async ({ page }) => {
	await signedIn(page, 'desktop');
	await page.emulateMedia({ colorScheme: 'light' });
	await recordFirstPaint(page);
	await page.goto('/');
	await openTasks(page);
	await expect(page.locator('.hb-card[data-needs]')).toHaveCount(1);
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
	expect(await firstPaint(page)).toEqual(['dark', dark]);

	await page.getByRole('button', { name: 'Account' }).click();
	await page.getByRole('link', { name: 'Settings' }).click();
	const lightChoice = page.getByRole('button', { name: 'Light', exact: true });
	const darkChoice = page.getByRole('button', { name: 'Dark', exact: true });
	await expect(darkChoice).toHaveAttribute('aria-pressed', 'true');
	await lightChoice.click();
	await expect(lightChoice).toHaveAttribute('aria-pressed', 'true');
	await expect(page.locator('html')).toHaveCSS('background-color', light);
	await expect(page.locator('html')).toHaveCSS('color-scheme', 'light');
	await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#f2efe3');

	await page.emulateMedia({ colorScheme: 'dark' });
	await page.reload();
	await expect(lightChoice).toHaveAttribute('aria-pressed', 'true');
	expect(await firstPaint(page)).toEqual(['light', light]);
	await darkChoice.click();
	await expect(page.locator('html')).toHaveCSS('background-color', dark);
	await page.reload();
	await expect(darkChoice).toHaveAttribute('aria-pressed', 'true');
	expect(await firstPaint(page)).toEqual(['dark', dark]);

	// System follows the device scheme, before the first paint as well as after.
	await page.emulateMedia({ colorScheme: 'light' });
	await page.getByRole('button', { name: 'System', exact: true }).click();
	await expect(page.locator('html')).toHaveCSS('background-color', light);
	await page.reload();
	expect(await firstPaint(page)).toEqual(['light', light]);
});

for (const theme of ['dark', 'light'] as const)
	for (const size of ['desktop', 'phone'] as const)
		test(`signed-in screens read in the ${theme} theme (${size})`, async ({ page }) => {
			await signedIn(page, size);
			await chooseTheme(page, theme);
			const weak: Record<string, string[]> = {};
			const check = async (name: string) => {
				await shot(page, `hub-${name}-${theme}-${size}`);
				const found = await weakText(page);
				if (found.length) weak[name] = found;
				expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
					sizes[size].width
				);
			};
			await page.goto('/');
			await openTasks(page);
			await expect(page.locator('.hb-card[data-needs]')).toHaveCount(1);
			await check('board');
			await page
				.getByRole('button', { name: /agents/i })
				.last()
				.click();
			await check('dock');
			for (const path of ['settings', 'devices', 'projects', 'about']) {
				await page.goto(`/${path}`);
				await expect(page.locator('h1').first()).toBeVisible();
				await page.waitForLoadState('networkidle');
				await check(path);
			}
			expect(weak).toEqual({});
		});
