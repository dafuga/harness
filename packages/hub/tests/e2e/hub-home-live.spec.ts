import { expect, test } from '../../../../test/support/browserTest';
import { column, needCards, openAsk } from './hub-home-click-through';
import { hubHomeFixture, needsYouHome, needsYouSizes } from './hub-home-fixture';
import { homeData, mockup } from './hub-home-fixture-data';
import { openTasks } from './hub-workspace-fixture';
import { linkedComputersFixture } from './linked-computers-fixture';
import { seedSealedHome, inspectSealedHome } from './sealed-home-fixture';
import { measureSealedHome, sealedHomeEvidence } from './sealed-home-evidence';
import { sealedHomeDelta } from './sealed-home-wire';

test.setTimeout(90000);

test('a signed-in account sees its linked Mac streaming sessions without connecting anything', async ({
	page
}) => {
	await hubHomeFixture(page, 'default');
	// No owner snapshot is stored for this account: only the Mac, over the encrypted channel, knows.
	await page.route('**/api/hub-home', (route) =>
		route.fulfill({ json: { granted: false, snapshot: null } })
	);
	const mac = homeData(mockup('default'));
	if (mac.overview.status !== 'ready') throw new Error('Expected a ready Tracker fixture');
	await linkedComputersFixture(page, mac);
	await page.goto('/');
	await openTasks(page);
	await expect(needCards(page)).toHaveCount(1);
	await expect(page.getByRole('button', { name: /Sessions running/ })).toContainText(
		String(mac.overview.liveSessions)
	);
	const computers = page.getByRole('list', { name: 'Computers' }).getByRole('listitem');
	await expect(computers).toHaveCount(mac.overview.machines.length);
	await expect(page.getByText('Connect your Mac')).toHaveCount(0);
	await expect(page.getByRole('link', { name: 'Connect a computer' })).toHaveCount(0);
	await page.getByRole('button', { name: /^Agents,/ }).click();
	await expect(page.locator('dialog.hd-panel .hd-row').first()).toBeVisible();
	await expect(page.getByText('Unknown')).toHaveCount(0);
	if (process.env.TAKE_SCREENSHOT)
		await page.screenshot({ path: test.info().outputPath('live-home.png'), fullPage: true });
});

test('with no Mac linked and nothing stored, Tasks asks to connect a Mac as the fallback', async ({
	page
}) => {
	await hubHomeFixture(page, 'default');
	await page.route('**/api/hub-home', (route) =>
		route.fulfill({ json: { granted: false, snapshot: null } })
	);
	await page.goto('/');
	await openTasks(page);
	await expect(page.getByRole('status').filter({ hasText: 'Connect your Mac' })).toContainText(
		'same Google account'
	);
	await expect(page.getByRole('link', { name: 'Connect a computer' })).toBeVisible();
	await expect(column(page, 'For you')).toContainText('Nothing for you');
	await expect(column(page, 'Waiting')).toContainText('Nothing here');
});

test('with nothing stored on the Hub, a card answer goes to the linked Mac over its connection', async ({
	page
}) => {
	await page.setViewportSize(needsYouSizes.desktop);
	const fixture = await hubHomeFixture(page, 'default');
	await page.route('**/api/hub-home', (route) =>
		route.fulfill({ json: { granted: false, snapshot: null } })
	);
	const asked = fixture.snapshot.agents.find((agent) => agent.options);
	if (!asked?.options) throw new Error('Expected a fixture ask with choices');
	delete asked.confirm;
	const chats: unknown[] = [];
	await linkedComputersFixture(page, fixture.snapshot, chats);
	await page.goto('/');
	await openTasks(page);
	const panel = await openAsk(page, 'Chief of Staff');
	await panel.getByRole('button', { name: new RegExp(asked.options[1].label) }).click();
	await expect.poll(() => chats.length).toBe(1);
	expect(chats[0]).toMatchObject({ itemId: asked.itemId, kind: 'answer', option: 2 });
	await expect(panel.getByRole('status')).toContainText('Answer sent');
	// The Hub never sees the answer: nothing is queued there.
	expect(fixture.sent).toHaveLength(0);
});

test('a flag without choices is not counted, listed or answerable', async ({ page }) => {
	await needsYouHome(page, 'desktop', 'no-choices');
	await expect(page.getByRole('button', { name: /^For you · / })).toHaveText(
		/For you\s*0\s*Nothing waiting/
	);
	await expect(needCards(page)).toHaveCount(0);
	await expect(page.getByRole('button', { name: /^Answer / })).toHaveCount(0);
	await expect(page.getByRole('group', { name: 'Choose an answer' })).toHaveCount(0);
	await expect(page.getByText(/\d+ needs? you/)).toHaveCount(0);
});

test('an approved browser opens its previously viewed session before Sealed Sync answers', async ({
	page
}) => {
	await hubHomeFixture(page, 'default');
	await seedSealedHome(page);
	await page.route('**/api/sync/v1/**', () => {});
	await page.goto('/');
	// Home has read its agents (the summary counts them) while Sealed Sync never answers.
	await expect(
		page.getByRole('list', { name: 'Summary' }).getByRole('listitem').filter({ hasText: 'Agents' })
	).toHaveText(/Agents\s*1/);
	await page.evaluate(() => document.fonts.ready.then(() => {}));
	const session = page.getByText('Synthetic Mac session', { exact: true });
	const transcript = page.getByText('Cached transcript canary', { exact: true });
	await session.waitFor({ timeout: 5000 }).then(
		() => session.click(),
		() => {}
	);
	await transcript.waitFor({ timeout: 1000 }).catch(() => {});
	await sealedHomeEvidence(page, 'sealed-cached', (file) => test.info().outputPath(file));
	await expect(session).toBeVisible({ timeout: 5000 });
	await expect(transcript).toBeVisible();
});

test('a cached session accepts authenticated delta and live frames only', async ({ page }) => {
	const home = await hubHomeFixture(page, 'default');
	const fixture = await seedSealedHome(page);
	const delta = await sealedHomeDelta(page, fixture);
	await page.goto('/');
	await page.getByRole('button', { name: 'Synthetic Mac session' }).click();
	await expect(page.getByLabel('Transcript', { exact: true })).toHaveText(
		'Cached transcript canary'
	);
	const live = page.getByLabel('Live output', { exact: true });
	await expect(live).toHaveText('· Durable delta canaryLive frame canary');
	await expect.poll(() => delta.cursors.length).toBeGreaterThan(0);
	expect(delta.cursors).toEqual(delta.cursors.map(() => 2));
	delta.release();
	const transcript = 'Cached transcript canary · Durable delta canary';
	await expect(page.getByLabel('Transcript', { exact: true })).toHaveText(transcript);
	await expect(live).toHaveText('Live frame canary');
	expect(await inspectSealedHome(page, fixture.scope, delta.id)).toEqual({
		cursor: 3,
		envelope: delta.envelope,
		extractable: [false, false]
	});
	await page.evaluate(() => document.fonts.ready.then(() => {}));
	await sealedHomeEvidence(page, 'sealed-live', (file) => test.info().outputPath(file));

	await page.unroute('**/api/sync/v1/**');
	await page.route('**/api/sync/v1/**', () => {});
	await page.reload();
	const button = page.getByRole('button', { name: 'Synthetic Mac session' });
	await button.click();
	await expect(page.getByLabel('Transcript', { exact: true })).toHaveText(transcript);
	const measurement = await measureSealedHome(page, button, transcript);
	await test.info().attach('cached-session-render', {
		body: JSON.stringify(measurement),
		contentType: 'application/json'
	});
	expect(measurement.p50).toBeLessThanOrEqual(50);
	expect(measurement.p95).toBeLessThanOrEqual(100);

	home.state.actor = { ...home.state.actor, id: 'google:other-fixture-account' };
	await page.reload();
	// The other account has no Home of its own: Tasks asks it to connect a Mac.
	await openTasks(page);
	await expect(page.getByRole('status').filter({ hasText: 'Connect your Mac' })).toBeVisible();
	await expect(page.getByRole('region', { name: 'Sessions', exact: true })).toHaveCount(0);
});
