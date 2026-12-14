import { expect, type Page } from '../../../../test/support/browserTest';
import { waitForHubStatus } from './hosted-fixture';
import { hubHomeFixture } from './hub-home-fixture';

/** Review screenshots are written only when HUB_QUOTA_SHOTS names a directory. */
export async function capture(page: Page, name: string) {
	const directory = process.env.HUB_QUOTA_SHOTS;
	if (directory) await page.screenshot({ path: `${directory}/${name}.png` });
}

export async function home(page: Page, width: number) {
	await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
	await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
	const fixture = await hubHomeFixture(page, 'default');
	await Promise.all([waitForHubStatus(page, '/api/hub-home', 200), page.goto('/?page=tasks')]);
	await expect(strip(page)).toContainText('64%');
	return fixture;
}

export const strip = (page: Page) => page.getByRole('button', { name: 'Quota details' });
export const meter = (page: Page, provider: 'Claude' | 'Codex' | 'Gemini') =>
	strip(page).locator('.hb-meter').filter({ hasText: provider });
/** The words a person can see: a phone and a wide screen show different ones. */
export const reads = (page: Page, provider: 'Claude' | 'Codex', words: RegExp) =>
	expect(meter(page, provider)).toHaveText(words, { useInnerText: true });

export async function openDialog(page: Page) {
	await strip(page).click();
	const dialog = page.getByRole('dialog', { name: 'Quota', exact: true });
	await expect(dialog).toBeVisible();
	return dialog;
}

/** Daniel's own two subscriptions: Claude with room left, Codex with the given weekly room left. */
export async function twoSubscriptions(page: Page, codexLeft: number, width = 1440) {
	const fixture = await home(page, width);
	const [first] = fixture.snapshot.providers.quota!;
	const limit = (id: string, label: string, left: number) => ({
		id,
		label,
		left,
		resetsAt: '2026-11-24T10:39:00.000Z'
	});
	fixture.snapshot.providers.quota = [
		{
			...first,
			id: 'claude',
			provider: 'claude',
			limits: [
				limit('session', '5-hour window', 62),
				limit('weekly', 'Weekly', 41),
				limit('weekly-fable', 'Weekly Fable', 80)
			]
		},
		{ ...first, id: 'codex', provider: 'codex', limits: [limit('secondary', 'Weekly', codexLeft)] }
	];
	await page.reload();
	await expect(strip(page)).toContainText('41%');
	return fixture;
}
