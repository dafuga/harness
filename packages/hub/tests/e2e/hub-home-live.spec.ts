import { expect, test } from '../../../../test/support/browserTest';
import { cardPanel, column, needCards, openAsk, showColumn } from './hub-home-click-through';
import { hubHomeFixture, needsYouHome, needsYouSizes } from './hub-home-fixture';
import { homeData, mockup } from './hub-home-fixture-data';
import { linkedComputersFixture } from './linked-computers-fixture';
import { captureNeedsYou } from './hub-home-capture';
import { buildHomeLiveOverview } from '../../../reports/src/lib/projects-sessions/hub-home/homeLiveOverview';
import { boardClock, boardSample } from './hub-home-board-fixture';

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

test('with no Mac linked and nothing stored, Home asks to connect a Mac as the fallback', async ({
	page
}) => {
	await hubHomeFixture(page, 'default');
	await page.route('**/api/hub-home', (route) =>
		route.fulfill({ json: { granted: false, snapshot: null } })
	);
	await page.goto('/');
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
	await expect(page.getByRole('button', { name: /^For you/ })).toHaveText(
		/For you\s*0\s*Nothing waiting/
	);
	await expect(needCards(page)).toHaveCount(0);
	await expect(page.getByRole('button', { name: /^Answer / })).toHaveCount(0);
	await expect(page.getByRole('group', { name: 'Choose an answer' })).toHaveCount(0);
	await expect(page.getByText(/\d+ needs? you/)).toHaveCount(0);
});

test('For you shows unread information and acknowledges only the messages in its open card', async ({
	page
}) => {
	await page.setViewportSize(needsYouSizes.desktop);
	const fixture = await hubHomeFixture(page, 'default');
	await page.route('**/api/hub-home', (route) =>
		route.fulfill({ json: { granted: false, snapshot: null } })
	);
	const title = 'Publish the sample seed list';
	const first = {
		id: '001795953600000-000001-fixture',
		text: 'The seed list is available.',
		by: 'Garden agent',
		at: '2026-11-28T18:30:00.000Z'
	};
	const next = { ...first, id: '001795953600000-000002-fixture', text: 'The print copy is ready.' };
	const info = { itemId: 'shipped', title, project: 'recipe-site', messages: [first] };
	const overview = buildHomeLiveOverview(boardSample(), boardClock);
	const chats: unknown[] = [];
	await linkedComputersFixture(
		page,
		() => ({ ...fixture.snapshot, liveOverview: { ...overview, forYou: [info] } }),
		chats,
		(input: { id: string }) => {
			info.messages = [next];
			return { id: input.id, status: 'sent' };
		}
	);
	await page.goto('/');
	await showColumn(page, 'For you');
	const unread = column(page, 'For you').getByRole('button', { name: title });
	await captureNeedsYou(page, 'for-you-board');
	await expect(unread).toBeVisible();
	await expect(needCards(page)).toHaveCount(1);
	await unread.click();
	const panel = cardPanel(page);
	await captureNeedsYou(page, 'for-you-detail');
	await expect(panel).toContainText(first.text);
	await expect(panel).toContainText(first.by);
	await panel.getByRole('button', { name: 'Mark as read', exact: true }).click();
	await expect
		.poll(() => chats)
		.toMatchObject([{ kind: 'info-read', itemId: info.itemId, infoIds: [first.id] }]);
	await expect(panel).toBeHidden();
	await expect(unread).toBeVisible();
	await unread.click();
	await expect(panel).toContainText(next.text);
	await expect(panel).not.toContainText(first.text);
	expect(fixture.sent).toHaveLength(0);
});
