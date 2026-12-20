import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page, type Locator } from '../../../../test/support/browserTest';
import { buildHomeLiveOverview } from '../../../reports/src/lib/projects-sessions/hub-home/homeLiveOverview';
import {
	buildHomeSnapshot,
	noProviders
} from '../../../reports/src/lib/projects-sessions/hub-home/homeTrackerProjection';
import { chooseTheme } from '../../../../test/support/chooseTheme';
import { weakText } from '../../../../test/support/weakText';
import { boardClock, boardSample } from './hub-home-board-fixture';
import { hubHomeFixture } from './hub-home-fixture';
import { webPushFixture } from './hub-web-push-fixture';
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

async function appearanceRow(settings: Locator, width: number) {
	const appearance = settings.getByRole('region', { name: 'Appearance' });
	const label = appearance.getByText('Colours', { exact: true });
	const choices = appearance.getByRole('group', { name: 'Theme' });
	await expect(label).toBeVisible();
	await expect(appearance.getByText(/Applies to this device only/)).toBeVisible();
	await expect(choices.getByRole('button')).toHaveText(['Dark', 'Light', 'System']);
	const text = (await label.boundingBox())!;
	const control = (await choices.boundingBox())!;
	if (width === 390) expect(control.y).toBeGreaterThan(text.y + text.height);
	else {
		expect(control.x).toBeGreaterThan(text.x + text.width);
		expect(control.y).toBeLessThan(text.y + text.height);
		expect(control.y + control.height).toBeGreaterThan(text.y);
	}
	return choices.getByRole('button', { name: 'System' });
}

async function settingsGeometry(settings: Locator, width: number) {
	const cards = settings.locator(':scope > section, :scope > [aria-label="Notifications"]');
	const widths = await cards.evaluateAll((nodes) => nodes.map((node) => node.clientWidth));
	expect(Math.max(...widths) - Math.min(...widths)).toBeLessThanOrEqual(2);
	if (width === 1440)
		expect(widths[0], 'desktop cards use the available width').toBeGreaterThan(760);
	if (width !== 390) return;
	for (const name of ['Layout', 'Theme']) {
		const group = settings.getByRole('group', { name });
		const space = await group.evaluate((element) => {
			const parent = element.closest('section')!;
			const style = getComputedStyle(parent);
			return (
				parent.clientWidth -
				parseFloat(style.paddingLeft) -
				parseFloat(style.paddingRight) -
				element.clientWidth
			);
		});
		expect(Math.abs(space), 'phone choices fill the card').toBeLessThanOrEqual(3);
	}
}

async function changeQuietHours(page: Page, notifications: Locator) {
	await notifications.getByRole('button', { name: 'Turn on notifications' }).click();
	await expect(notifications).toContainText('quiet 22:00–08:00 Lisbon');
	await notifications.getByRole('button', { name: 'Notification settings' }).click();
	const dialog = page.getByRole('dialog', { name: 'Notifications' });
	await dialog.getByLabel('Until').fill('07:30');
	await dialog.getByRole('button', { name: 'Save' }).click();
	await expect(notifications).toContainText('quiet 22:00–07:30');
}

for (const width of [390, 768, 1440]) {
	test(`workspace Settings choices and account at ${width}`, async ({ page }) => {
		await page.setViewportSize({ width, height: 900 });
		const { writes } = await webPushFixture(page, { permission: 'default' });
		const lastSeenAt = new Date(boardClock).toISOString();
		const devices = ['Phone', 'Laptop'].map((name) => ({ id: name, name, lastSeenAt }));
		await page.route('**/api/account/devices', (route) =>
			route.fulfill({ json: { devices, currentDeviceId: 'Phone' } })
		);
		await page.goto('/?page=settings');
		const settings = page.locator('[data-harness-component="settings-page"]');
		await settings.waitFor({ timeout: 45000 });
		const account = settings.getByRole('region', { name: 'Account' });
		await expect(account).toContainText('ada@example.invalid');
		const notifications = settings.getByRole('group', { name: 'Notifications' });
		await expect(notifications).toHaveAttribute('data-device', 'off');
		await expect(account).toContainText('2 signed-in devices');
		await page.evaluate(async () => {
			await document.fonts.ready;
			await Promise.all([...document.images].map((image) => image.decode()));
		});
		await shot(page, `workspace-settings-${width}`);
		const system = await appearanceRow(settings, width);
		await settingsGeometry(settings, width);
		await notifications.evaluate((element) => element.scrollIntoView({ block: 'center' }));
		await shot(page, `workspace-notifications-${width}`);
		await expect(account).toContainText('Owner');
		await expect(page.locator('.page-contracts')).toBeVisible();
		const order =
			'[aria-label="Account"]:first-child + [aria-label="Tasks"] + [aria-label="Appearance"]';
		await expect(settings.locator(order + ' + [aria-label="Notifications"]')).toBeVisible();
		await changeQuietHours(page, notifications);
		expect(writes[0]).toMatchObject({ method: 'POST', path: '/api/push/subscription' });
		expect(writes.at(-1)?.body).toEqual({ quiet: { enabled: true, start: '22:00', end: '07:30' } });
		const devicesLink = account.getByRole('link', { name: 'Devices' });
		await expect(devicesLink).toHaveAttribute('href', '/devices');
		await expect(account.getByRole('button', { name: 'Sign out' })).toBeVisible();
		const split = settings.getByRole('switch');
		await system.click();
		await split.click();
		const list = settings.getByRole('button', { name: 'List', exact: true });
		await list.click();
		await page.route('**/api/hub-home', (route) =>
			route.fulfill({ json: { granted: false, snapshot: null } })
		);
		await page.route('**/api/account/devices', (route) => route.fulfill({ json: {} }));
		await page.route('**/api/push', (route) => route.fulfill({ json: { available: false } }));
		await Promise.all([page.waitForResponse(/\/api\/push$/), page.reload()]);
		await expect(system).toHaveAttribute('aria-pressed', 'true');
		await expect(split).toHaveAttribute('aria-checked', 'false');
		await expect(list).toHaveAttribute('aria-pressed', 'true');
		await expect(account).toContainText('ada@example.invalid');
		await expect(account).not.toContainText(/Owner|\d+ signed-in device/);
		await expect(notifications).toHaveCount(0);
	});
}
