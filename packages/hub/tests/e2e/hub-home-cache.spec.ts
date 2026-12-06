import { expect, test, type Page } from '../../../../test/support/browserTest';
import { needsYouHome } from './hub-home-fixture';
import { captureNeedsYou } from './hub-home-capture';
import { openAsk, rowOf, showColumn } from './hub-home-click-through';

test.setTimeout(60000);

/** Hold the next Home read across a reload without delaying sign-in. */
async function holdHome(page: Page) {
	let release = () => {};
	const waiting = new Promise<void>((resolve) => (release = resolve));
	await page.route('**/api/hub-home', async (route) => {
		await waiting;
		await route.fallback();
	});
	return release;
}

test('a tapped choice is checked against live Home after restoring a cached ask', async ({
	page,
	browserErrors,
	baseURL
}) => {
	const fixture = await needsYouHome(page, 'desktop', 'two-asks');
	const marker = page.getByRole('status', { name: 'Home data freshness' });
	const homeRoute = '**/api/hub-home';
	browserErrors.expectError({
		type: 'console',
		message:
			'Failed to load resource: the server responded with a status of 503 (Service Unavailable)',
		source: new URL('/api/hub-home', baseURL).href,
		reason: 'The Home endpoint fails once during the Tracker outage.'
	});
	await page.route(homeRoute, (route) => route.fulfill({ status: 503, json: {} }), { times: 1 });
	await page.reload({ waitUntil: 'domcontentloaded' });
	await showColumn(page, 'Needs you');
	await expect(marker).toHaveText(/^As of /);
	await expect(rowOf(page, 'harbor')).toContainText('Ship harbor?');
	await page.route(
		homeRoute,
		(route) =>
			route.fulfill({
				json: {
					granted: true,
					actorId: fixture.state.actor.id,
					snapshot: { ...fixture.snapshot, incomplete: true, agents: [], openAsks: [] }
				}
			}),
		{ times: 1 }
	);
	await page.reload({ waitUntil: 'domcontentloaded' });
	await showColumn(page, 'Needs you');
	await captureNeedsYou(page, 'hub-home-after-incomplete');
	await expect(rowOf(page, 'harbor')).toContainText('Ship harbor?');
	await expect(marker).toHaveText(/^As of /);
	const release = await holdHome(page);
	await page.reload({ waitUntil: 'domcontentloaded' });
	await showColumn(page, 'Needs you');
	await expect(marker).toHaveText('Updating…');
	await captureNeedsYou(page, 'hub-home-cached');
	const viewport = page.viewportSize()!;
	await page.setViewportSize({ width: 390, height: 844 });
	await showColumn(page, 'Needs you');
	await expect(rowOf(page, 'harbor')).toBeVisible();
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
	const navigation = page.getByRole('navigation', { name: 'Main tabs', exact: true });
	expect(
		await navigation.evaluate(({ scrollWidth, clientWidth }) => scrollWidth <= clientWidth)
	).toBe(true);
	await captureNeedsYou(page, 'hub-home-cached-phone');
	await page.setViewportSize(viewport);
	const choice = (await openAsk(page, 'harbor')).getByRole('button', { name: /Hold harbor/ });
	await choice.click();
	expect(fixture.sent).toHaveLength(0);
	const harbor = fixture.snapshot.agents.find(({ id }) => id === 'harbor')!;
	harbor.question = 'Review harbor again?';
	release();
	await expect(rowOf(page, 'harbor')).toContainText('Review harbor again?');
	await expect(marker).toBeEmpty();
	expect(fixture.sent).toHaveLength(0);
	await page.keyboard.press('Escape');
	await openAsk(page, 'harbor');
	await choice.click();
	await expect.poll(() => fixture.sent.length).toBe(1);
	expect(fixture.sent[0]).toMatchObject({ agentId: 'harbor', kind: 'answer', option: 2 });
});

test('sign-out clears Home cache and another account cannot restore it', async ({ page }) => {
	const fixture = await needsYouHome(page, 'desktop', 'two-asks');
	const owner = fixture.state.actor;
	const release = await holdHome(page);
	try {
		fixture.state.actor = { ...owner, id: 'fixture-other-account', name: 'Other account' };
		await page.reload({ waitUntil: 'domcontentloaded' });
		const account = page.getByRole('button', { name: 'Account', exact: true });
		await expect(account).toContainText('Other account');
		await expect(page.getByText('Ship harbor?', { exact: true })).toHaveCount(0);

		fixture.state.actor = owner;
		await page.reload({ waitUntil: 'domcontentloaded' });
		await expect(account).toContainText(owner.name);
		await expect(rowOf(page, 'harbor')).toContainText('Ship harbor?');
		await account.click();
		await page.getByRole('button', { name: 'Sign out', exact: true }).click();
		await expect(account).toHaveCount(0);

		fixture.state.signedIn = true;
		await page.reload({ waitUntil: 'domcontentloaded' });
		await expect(account).toContainText(owner.name);
		await expect(page.getByText('Ship harbor?', { exact: true })).toHaveCount(0);
	} finally {
		release();
	}
});
