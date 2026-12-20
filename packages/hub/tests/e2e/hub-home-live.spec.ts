import { expect, test } from '../../../../test/support/browserTest';
import { column, needCards, openAsk } from './hub-home-click-through';
import { hubHomeFixture, needsYouHome, needsYouSizes } from './hub-home-fixture';
import { homeClock, homeData, mockup } from './hub-home-fixture-data';
import { liveWorkspaceFixture, openTasks } from './hub-workspace-fixture';
import { linkedComputersFixture } from './linked-computers-fixture';

test.setTimeout(90000);

test('a signed-in account sees its linked Mac streaming sessions without connecting anything', async ({
	page
}) => {
	await page.setViewportSize(needsYouSizes.desktop);
	await hubHomeFixture(page, 'default');
	await liveWorkspaceFixture(page);
	// No owner snapshot is stored for this account: only the Mac, over the encrypted channel, knows.
	await page.route('**/api/hub-home', (route) =>
		route.fulfill({ json: { granted: false, snapshot: null } })
	);
	const mac = homeData(mockup('default'));
	if (mac.overview.status !== 'ready') throw new Error('Expected a ready Tracker fixture');
	const first = await linkedComputersFixture(page, mac);
	const second = await linkedComputersFixture(page, {
		...mac,
		providerPreference: {
			provider: 'claude',
			until: new Date(homeClock + 3_600_000).toISOString()
		}
	});
	await page.route(/\/api\/remote\/hosts\?linked=1$/, (route) =>
		route.fulfill({ json: { computers: [first, { ...second, name: 'Second Mac' }] } })
	);
	await page.goto('/');
	await expect(page.getByRole('region', { name: 'Computers' })).toContainText(
		'2 linked computers shared across Work and Personal.',
		{ timeout: 45_000 }
	);
	await expect(
		page.getByRole('list', { name: 'Summary' }).getByRole('listitem').filter({
			hasText: 'Needs you'
		})
	).toHaveText(/Needs you\s*1/, { timeout: 45_000 });
	await expect(page.getByRole('link', { name: 'Connect a computer' })).toHaveCount(0);
	const preference = page.getByRole('status', { name: 'Model provider' });
	if (process.env.TAKE_SCREENSHOT) {
		await page.evaluate(async () => {
			await document.fonts.ready;
			await Promise.all(Array.from(document.images, (image) => image.decode()));
		});
		await page.screenshot({
			path: test.info().outputPath('linked-model-provider.png'),
			fullPage: true,
			animations: 'disabled'
		});
	}
	await expect(preference).toContainText('Claude only until');
	await openTasks(page);
	await expect(needCards(page)).toHaveCount(1);
	await expect(page.getByRole('button', { name: /Sessions running/ })).toContainText(
		String(mac.overview.liveSessions)
	);
	const computers = page.getByRole('list', { name: 'Computers' }).getByRole('listitem');
	await expect(computers).toHaveCount(mac.overview.machines.length);
	await expect(page.getByText('Connect your Mac')).toHaveCount(0);
	await page.locator('[data-page="agents"]:visible').click();
	await expect(page.getByRole('button', { name: 'Agent conversations' })).toHaveCount(0);
	await expect(page.getByRole('button', { name: 'Add agent' })).toHaveCount(0);
	await page.getByRole('button', { name: 'Open chat with Grok Bot' }).click();
	await page.locator('dialog.hd-panel').getByRole('button', { name: 'Back to agents' }).click();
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
	await expect(column(page, 'Needs you')).toContainText('Nothing needs you');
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
	await expect(page.getByRole('button', { name: /Needs you/ })).toHaveText(
		/Needs you\s*0\s*Nothing waiting/
	);
	await expect(needCards(page)).toHaveCount(0);
	await expect(page.getByRole('button', { name: /^Answer / })).toHaveCount(0);
	await expect(page.getByRole('group', { name: 'Choose an answer' })).toHaveCount(0);
	await expect(page.getByText(/\d+ needs? you/)).toHaveCount(0);
});
