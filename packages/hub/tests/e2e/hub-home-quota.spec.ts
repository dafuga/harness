import { expect, test, type Page } from '../../../../test/support/browserTest';
import { waitForHubStatus } from './hosted-fixture';
import { hubHomeFixture } from './hub-home-fixture';
import { liveWorkspaceFixture, openTasks } from './hub-workspace-fixture';

/** The quota a person reads at a glance: the stats strip and the dialog, down to nothing left. */
test.setTimeout(60000);

/** Review screenshots are written only when HUB_QUOTA_SHOTS names a directory. */
async function capture(page: Page, name: string) {
	const directory = process.env.HUB_QUOTA_SHOTS;
	if (directory) await page.screenshot({ path: `${directory}/${name}.png` });
}

async function home(page: Page, width: number) {
	await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
	await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
	const fixture = await hubHomeFixture(page, 'default');
	await liveWorkspaceFixture(page);
	await Promise.all([waitForHubStatus(page, '/api/hub-home', 200), page.goto('/')]);
	await openTasks(page);
	await expect(strip(page)).toContainText('64%');
	return fixture;
}

async function reloadTasks(page: Page) {
	await page.reload();
	await openTasks(page);
}

const strip = (page: Page) => page.getByRole('button', { name: 'Quota details' });
const meter = (page: Page, provider: 'Claude' | 'Codex' | 'Gemini') =>
	strip(page).locator('.hb-meter').filter({ hasText: provider });
/** The words a person can see: a phone and a wide screen show different ones. */
const reads = (page: Page, provider: 'Claude' | 'Codex', words: RegExp) =>
	expect(meter(page, provider)).toHaveText(words, { useInnerText: true });

async function openDialog(page: Page) {
	await strip(page).click();
	const dialog = page.getByRole('dialog', { name: 'Quota', exact: true });
	await expect(dialog).toBeVisible();
	return dialog;
}

async function openDetails(page: Page) {
	const dialog = await openDialog(page);
	await dialog.getByText('Subscription details', { exact: true }).click();
	return dialog;
}

/** Daniel's own two subscriptions: Claude with room left, Codex with the given weekly room left. */
async function twoSubscriptions(page: Page, codexLeft: number, width = 1440) {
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
	await reloadTasks(page);
	await expect(strip(page)).toContainText('41%');
	return fixture;
}

for (const width of [1440, 768, 390])
	test(`Antigravity shows both quota groups at ${width}px`, async ({ page }) => {
		const fixture = await twoSubscriptions(page, 98, width);
		const quota = fixture.snapshot.providers.quota!;
		const resetsAt = '2026-11-24T10:39:00.000Z';
		quota.push({
			...quota[0],
			id: 'gemini',
			provider: 'gemini',
			plan: 'Google AI Ultra (MOCK)',
			account: null,
			history: [],
			agents: [],
			limits: [
				{ id: 'weekly', label: 'Weekly · Gemini', left: 99.99, resetsAt },
				{ id: 'session', label: '5-hour · Gemini', left: 99.98, resetsAt },
				{ id: 'weekly-claude-gpt', label: 'Weekly · Claude and GPT', left: 100, resetsAt: null },
				{ id: 'session-claude-gpt', label: '5-hour · Claude and GPT', left: 100, resetsAt: null }
			]
		});
		await reloadTasks(page);
		await expect(meter(page, 'Gemini')).toContainText('99.99%');
		const box = await meter(page, 'Gemini').boundingBox();
		expect(box!.x).toBeGreaterThanOrEqual(0);
		expect(box!.x + box!.width).toBeLessThanOrEqual(width);
		await page.evaluate(() => document.fonts.ready);
		await capture(page, `quota-strip-gemini-${width}`);
		const card = (await openDetails(page)).getByRole('region', { name: 'Google Antigravity' });
		await expect(card.getByText('Google AI Ultra (MOCK)', { exact: false })).toBeVisible();
		await expect(card.getByRole('meter', { name: 'Weekly · Gemini remaining' })).toHaveAttribute(
			'aria-valuenow',
			'99.99'
		);
		await expect(card.locator('.hh-q-short')).toContainText('99.98%');
		for (const window of ['Weekly', '5-hour'])
			await expect(
				card.getByRole('meter', { name: `${window} · Claude and GPT remaining` })
			).toHaveAttribute('aria-valuenow', '100');
		await card.scrollIntoViewIfNeeded();
		await capture(page, `quota-dialog-gemini-${width}`);
	});

for (const width of [1440, 390])
	test(`the strip shows both subscriptions and an empty one is out of quota at ${width}px`, async ({
		page
	}) => {
		await twoSubscriptions(page, 0, width);
		await expect(strip(page)).not.toContainText('Almost out');
		await expect(strip(page).locator('.hb-meter')).toHaveCount(2);
		await reads(page, 'Claude', /41%/);
		await reads(page, 'Codex', /0%/);
		await expect(meter(page, 'Codex').getByText('Weekly 0% left')).toHaveAttribute(
			'title',
			'Out of quota'
		);
		for (const provider of ['Claude', 'Codex'] as const) {
			const box = (await meter(page, provider).boundingBox())!;
			expect(box.x).toBeGreaterThanOrEqual(0);
			expect(box.x + box.width).toBeLessThanOrEqual(width);
		}
		await capture(page, `quota-strip-out-${width}`);
	});

for (const width of [1440, 390])
	test(`weekly quota leads the compact readings at ${width}px`, async ({ page }) => {
		const fixture = await twoSubscriptions(page, 98, width);
		fixture.snapshot.providers.quota![1].credits = '23724.9714480000';
		await reloadTasks(page);
		await expect(strip(page)).toContainText('41%');
		await page.evaluate(() => document.fonts.ready);
		await capture(page, `quota-strip-weekly-${width}`);
		await reads(page, 'Claude', /^Claude\s+Weekly 41% left\s+5-hour 62% left$/);
		await reads(page, 'Codex', /^Codex\s+Weekly 98% left\s+23,725 credits$/);
		expect((await strip(page).boundingBox())!.height).toBeLessThanOrEqual(84);
		const dialog = await openDialog(page);
		await capture(page, `quota-dialog-weekly-${width}`);
		const claude = dialog.getByRole('region', { name: 'Claude', exact: true });
		await expect(claude).toHaveText(/^Claude\s+Weekly 41% left\s+5-hour 62% left$/, {
			useInnerText: true
		});
		await expect(dialog.getByRole('region', { name: 'Codex', exact: true })).toContainText(
			'23,725 credits'
		);
		await expect(dialog.getByText('Weekly usage · Last 7 days').first()).toBeHidden();
	});

test('a spent weekly limit reads out of quota; a single model running out does not', async ({
	page
}) => {
	const fixture = await twoSubscriptions(page, 50);
	const [claude] = fixture.snapshot.providers.quota!;
	claude.limits[2].left = 0;
	await reloadTasks(page);
	await reads(page, 'Claude', /41% left/);
	await expect(meter(page, 'Claude')).not.toContainText('Out of quota');
	claude.limits[1].left = 0;
	await reloadTasks(page);
	await reads(page, 'Claude', /Weekly 0% left/);
});

test('an empty limit reads out of quota in the strip and the dialog too', async ({ page }) => {
	await twoSubscriptions(page, 0);
	await reads(page, 'Codex', /Weekly 0% left/);
	await expect(strip(page)).not.toContainText('Almost out');
	const dialog = await openDetails(page);
	await expect(dialog.getByText('Out of quota', { exact: true }).first()).toBeVisible();
	await expect(dialog.getByText('2 subscriptions · 1 out of quota', { exact: true })).toBeVisible();
	await expect(dialog).not.toContainText('Almost out');
	await capture(page, 'quota-dialog-out');
	await page.keyboard.press('Escape');
	await expect(strip(page)).toBeFocused();
});

for (const [left, word] of [
	[1, 'Almost out'],
	[9, 'Almost out'],
	[10, 'Low']
] as const)
	test(`${left}% left reads ${word} in the strip`, async ({ page }) => {
		await twoSubscriptions(page, left);
		await expect(meter(page, 'Codex').getByText(`Weekly ${left}% left`)).toHaveAttribute(
			'title',
			word
		);
		await expect(strip(page)).not.toContainText('Out of quota');
	});

test('a subscription with no current reading says its usage is unknown', async ({ page }) => {
	const fixture = await twoSubscriptions(page, 50);
	const [claude, codex] = fixture.snapshot.providers.quota!;
	for (const quota of [[codex], [{ ...claude, readAt: '2026-11-21T19:30:00.000Z' }, codex]]) {
		fixture.snapshot.providers.quota = quota;
		await reloadTasks(page);
		await reads(page, 'Claude', /Claude\s+Usage unknown/i);
		await expect(meter(page, 'Claude')).not.toContainText('%');
		await reads(page, 'Codex', /50% left/);
	}
	await page.setViewportSize({ width: 390, height: 844 });
	await reads(page, 'Claude', /Claude\s+Usage unknown/i);
});

for (const [balance, shown] of [
	['23724.9714480000', '23,725'],
	['4.5000000000', '4.5'],
	['Unlimited', 'Unlimited']
] as const)
	test(`a credit balance of ${balance} reads ${shown}`, async ({ page }) => {
		const fixture = await twoSubscriptions(page, 50);
		fixture.snapshot.providers.quota![1].credits = balance;
		await reloadTasks(page);
		const codex = (await openDetails(page)).getByRole('region', { name: 'Codex' });
		await expect(codex.locator('.hh-q-credits strong')).toHaveText(shown);
	});

test('the Quota dialog says when it was read as a Lisbon day and time', async ({ page }) => {
	const fixture = await twoSubscriptions(page, 50);
	fixture.snapshot.providers.quota = fixture.snapshot.providers.quota!.map((entry) => ({
		...entry,
		readAt: '2026-07-21T21:28:00.000Z'
	}));
	await reloadTasks(page);
	const dialog = await openDetails(page);
	await expect(dialog.getByText('Read 21 Jul 22:28', { exact: true }).first()).toBeVisible();
	await expect(dialog).not.toContainText('PM');
});
