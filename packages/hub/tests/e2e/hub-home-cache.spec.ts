import { expect, test, type Locator, type Page } from '../../../../test/support/browserTest';
import { hubHomeFixture, needsYouSizes } from './hub-home-fixture';
import { checkContrast } from './hub-workspace-fixture';
import { captureNeedsYou } from './hub-home-capture';
import { waitForHubStatus } from './hosted-fixture';
import { at } from './hub-home-fixture-quota';

test.setTimeout(60000);

/** Wait for sign-in independently of the Home response that the test may hold. */
async function reloadSignedHome(page: Page) {
	await Promise.all([
		waitForHubStatus(page, '/api/auth/status', 200),
		page.reload({ waitUntil: 'domcontentloaded' })
	]);
}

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

async function checkPlacement(marker: Locator, shell: Locator) {
	const row = (await marker.boundingBox())!;
	expect.soft(row.y + row.height).toBeLessThanOrEqual((await shell.boundingBox())!.y);
	// Header and dock already scroll. The status must not push the Tasks bottom down.
	const tasks = shell.locator('[data-harness-component="tasks-page"]');
	const box = (await tasks.boundingBox())!;
	const { height, y } = (await shell.boundingBox())!;
	expect.soft(box.height).toBeGreaterThan(0);
	expect.soft(box.y + box.height).toBeLessThanOrEqual(y + height);
	expect.soft(height + row.height).toBeCloseTo(shell.page().viewportSize()!.height, 0);
}

async function checkBottom(page: Page, marker: Locator, size: string) {
	await expect(page.getByPlaceholder(/Add a task/)).toHaveCount(0);
	await page.locator('.opus-tasks').getByPlaceholder('Find a task').click({ trial: true });
	await captureNeedsYou(page, `tasks-bottom-${size}`);
	await marker.evaluate((node) => node.scrollIntoView({ block: 'start' }));
}

test('signed Tasks identifies cached counts through incomplete and live refreshes', async ({
	page
}) => {
	const { snapshot } = await hubHomeFixture(page, 'default');
	const run = { ...snapshot.scheduled[0], at: at(60) };
	snapshot.scheduled = [run];
	snapshot.agents = [];
	const count = page.getByText(/^\d+ open across/);
	const marker = page.getByRole('status', { name: 'Home data freshness' });
	const shell = page.locator('[data-harness-component="app-shell"]');
	const shellTop = () => shell.evaluate((node) => node.getBoundingClientRect().top);
	const sizes = { ...needsYouSizes, narrow: { width: 320, height: 640 } };
	await page.setViewportSize(sizes.narrow);
	await page.goto('/tasks');
	await expect(count).toHaveText(/^1 open /, { timeout: 45000 });
	const liveTop = await shellTop();
	await checkPlacement(marker, shell);
	snapshot.incomplete = true;
	await reloadSignedHome(page);
	await expect(count).toHaveText(/^1 open /);
	await expect(marker).toHaveText(/^As of /);
	await expect(marker).toBeInViewport();
	await captureNeedsYou(page, 'tasks-as-of');
	await checkPlacement(marker, shell);
	expect.soft(await shellTop()).toBe(liveTop);

	delete snapshot.incomplete;
	snapshot.scheduled.push({ ...run, id: 'second', title: 'Review the release' });
	const release = await holdHome(page);
	try {
		await reloadSignedHome(page);
		for (const [size, viewport] of Object.entries(sizes)) {
			await page.setViewportSize(viewport);
			await expect(count).toHaveText(/^1 open /);
			await expect(marker).toHaveText('Updating…');
			await expect(marker).toBeInViewport({ ratio: 1 });
			await checkContrast(marker);
			await checkPlacement(marker, shell);
			expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
				viewport.width
			);
			await captureNeedsYou(page, `tasks-updating-${size}`);
			await checkBottom(page, marker, size);
		}
		expect.soft(await shellTop()).toBe(liveTop);
	} finally {
		release();
	}
	await expect(count).toHaveText(/^2 open /);
	await expect(marker).toBeEmpty();
	await checkPlacement(marker, shell);
	expect(await shellTop()).toBe(liveTop);
});

async function cachedAsk(page: Page, path: string) {
	const fixture = await hubHomeFixture(page, 'default');
	const harbor = {
		itemId: 'item-harbor',
		agentId: 'harbor',
		agentName: 'harbor',
		title: 'Ship harbor?',
		question: 'Ship harbor?',
		since: at(-10),
		options: [
			{ label: 'Ship harbor now', effect: 'Merges and releases.' },
			{ label: 'Hold harbor', effect: 'Waits a day.' }
		]
	};
	fixture.snapshot.openAsks = [harbor];
	await page.setViewportSize(needsYouSizes.desktop);
	await page.goto(path);
	await expect(page.getByText(harbor.question, { exact: true }).first()).toBeVisible({
		timeout: 45000
	});
	return { ...fixture, harbor };
}

async function checkCachedPhone(page: Page) {
	const viewport = page.viewportSize()!;
	await page.setViewportSize(needsYouSizes.phone);
	await expect(page.getByRole('button', { name: 'Ship harbor?', exact: true })).toBeVisible();
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
		needsYouSizes.phone.width
	);
	const navigation = page.getByRole('navigation', { name: 'Main tabs', exact: true });
	expect(
		await navigation.evaluate(({ scrollWidth, clientWidth }) => scrollWidth <= clientWidth)
	).toBe(true);
	await captureNeedsYou(page, 'hub-home-cached-phone');
	await page.setViewportSize(viewport);
}

async function incompleteHome(
	page: Page,
	{ state, snapshot }: Awaited<ReturnType<typeof hubHomeFixture>>
) {
	await page.route(
		'**/api/hub-home',
		(route) =>
			route.fulfill({
				json: {
					granted: true,
					actorId: state.actor.id,
					snapshot: { ...snapshot, incomplete: true, agents: [], openAsks: [] }
				}
			}),
		{ times: 1 }
	);
}

test('a tapped choice is checked against live Home after restoring a cached ask', async ({
	page,
	browserName,
	browserErrors,
	baseURL
}) => {
	const fixture = await cachedAsk(page, '/tasks');
	const card = page.getByRole('button', { name: 'Ship harbor?', exact: true });
	const marker = page.getByRole('status', { name: 'Home data freshness' });
	const homeRoute = '**/api/hub-home';
	if (browserName === 'chromium')
		browserErrors.expectError({
			type: 'console',
			message:
				'Failed to load resource: the server responded with a status of 503 (Service Unavailable)',
			source: new URL('/api/hub-home', baseURL).href,
			reason: 'The Home endpoint fails once during the Tracker outage.'
		});
	await page.route(homeRoute, (route) => route.fulfill({ status: 503, json: {} }), { times: 1 });
	await Promise.all([waitForHubStatus(page, '/api/hub-home', 503), reloadSignedHome(page)]);
	await expect(marker).toHaveText(/^As of /);
	await expect(card).toBeVisible();
	await incompleteHome(page, fixture);
	await reloadSignedHome(page);
	await expect(card).toBeVisible();
	await expect(marker).toHaveText(/^As of /);
	await captureNeedsYou(page, 'hub-home-after-incomplete');
	const release = await holdHome(page);
	await reloadSignedHome(page);
	await expect(marker).toHaveText('Updating…');
	await captureNeedsYou(page, 'hub-home-cached');
	await checkCachedPhone(page);
	await card.click();
	const choice = page.getByRole('button', { name: /Hold harbor/ });
	await choice.click();
	expect(fixture.sent).toHaveLength(0);
	fixture.harbor.title = fixture.harbor.question = 'Review harbor again?';
	release();
	const updated = page.getByRole('button', { name: 'Review harbor again?', exact: true });
	await expect(updated).toHaveCount(1);
	await expect(marker).toBeEmpty();
	expect(fixture.sent).toHaveLength(0);
	await page.keyboard.press('Escape');
	await updated.click();
	await choice.click();
	await expect.poll(() => fixture.sent.length).toBe(1);
	expect(fixture.sent[0]).toMatchObject({ agentId: 'harbor', kind: 'answer', option: 2 });
});

test('sign-out clears Home cache and another account cannot restore it', async ({ page }) => {
	const fixture = await cachedAsk(page, '/');
	const owner = fixture.state.actor;
	const release = await holdHome(page);
	try {
		fixture.state.actor = { ...owner, id: 'fixture-other-account', name: 'Other account' };
		await reloadSignedHome(page);
		const account = page.getByRole('button', { name: /, profile$/ });
		await expect(account).toHaveAccessibleName('Other account, profile');
		await expect(page.getByText('Ship harbor?', { exact: true })).toHaveCount(0);

		fixture.state.actor = owner;
		await reloadSignedHome(page);
		await expect(account).toHaveAccessibleName(owner.name + ', profile');
		await expect(page.getByText('Ship harbor?', { exact: true }).first()).toBeVisible();
		await account.click();
		const profile = page.getByRole('dialog', { name: 'Profile' });
		await expect(profile).toBeVisible();
		await expect(profile.getByRole('link')).toHaveCount(0);
		await profile.getByRole('button', { name: 'Log out', exact: true }).click();
		await expect(account).toHaveCount(0);

		fixture.state.signedIn = true;
		await reloadSignedHome(page);
		await expect(account).toHaveAccessibleName(owner.name + ', profile');
		await expect(page.getByText('Ship harbor?', { exact: true })).toHaveCount(0);
	} finally {
		release();
	}
});
