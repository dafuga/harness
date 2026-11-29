import { expect, test, type Page } from '../../../../test/support/browserTest';
import { buildHomeLiveOverview } from '../../../reports/src/lib/projects-sessions/hub-home/homeLiveOverview';
import {
	buildHomeSnapshot,
	noProviders
} from '../../../reports/src/lib/projects-sessions/hub-home/homeTrackerProjection';
import { cardPanel, column, needCards, openAsk, showColumn } from './hub-home-click-through';
import { boardClock, boardSample, pullLink } from './hub-home-board-fixture';
import { hubHomeFixture } from './hub-home-fixture';
import { backgroundLightness } from './hosted-home';
import { linkedComputersFixture } from './linked-computers-fixture';
import { chooseTheme } from '../../../../test/support/chooseTheme';

/** The Home board, drawn from made-up Tracker records that a synthetic linked Mac answers with. */
test.setTimeout(60000);

const sizes = { desktop: { width: 1440, height: 900 }, phone: { width: 390, height: 844 } };
const columns = [
	['To do', 7],
	['In progress', 2],
	['Blocked', 2],
	['Done', 1]
] as const;

async function boardHome(
	page: Page,
	size: keyof typeof sizes,
	scheme: 'light' | 'dark' = 'dark',
	older = false
) {
	await page.setViewportSize(sizes[size]);
	await chooseTheme(page, scheme);
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await hubHomeFixture(page, 'default');
	await page.clock.setFixedTime(boardClock);
	// Nothing is stored on the Hub: the board comes only from the linked Mac.
	await page.route('**/api/hub-home', (route) =>
		route.fulfill({ json: { granted: false, snapshot: null } })
	);
	const sources = boardSample();
	const liveOverview = buildHomeLiveOverview(sources, boardClock);
	if (older) delete liveOverview.board;
	const answer = { ...buildHomeSnapshot(sources, noProviders, boardClock), liveOverview };
	const chats: unknown[] = [];
	await linkedComputersFixture(page, answer, chats);
	await page.goto('/');
	// A phone starts on In progress, so the question's card is there but not yet shown.
	await expect(page.locator('.hb-card[data-needs]')).toHaveCount(1);
	return chats;
}

async function noSidewaysScroll(page: Page, width: number) {
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
		width
	);
}

const titles = (page: Page, name: (typeof columns)[number][0]) =>
	column(page, name).locator('.hb-open');

for (const scheme of ['light', 'dark'] as const) {
	test(`four columns with their counts sit side by side (desktop, ${scheme})`, async ({ page }) => {
		await boardHome(page, 'desktop', scheme);
		const boxes = [];
		for (const [name, total] of columns) {
			await expect(column(page, name).getByRole('heading', { name })).toBeVisible();
			await expect(column(page, name).locator('.hb-column-head .hb-count')).toHaveText(
				name === 'Done' ? `${total} this week` : String(total)
			);
			boxes.push((await column(page, name).boundingBox())!);
		}
		expect(new Set(boxes.map((box) => Math.round(box.y))).size).toBe(1);
		for (let index = 1; index < boxes.length; index++)
			expect(boxes[index].x).toBeGreaterThan(boxes[index - 1].x + boxes[index - 1].width);
		await expect(page.getByRole('group', { name: 'Show one column' })).toBeHidden();
		const lightness = await backgroundLightness(page);
		if (scheme === 'light') expect(lightness).toBeGreaterThan(0.85);
		else expect(lightness).toBeLessThan(0.2);
		await noSidewaysScroll(page, 1440);
	});

	test(`an iPhone switches between the four columns (${scheme})`, async ({ page }) => {
		await boardHome(page, 'phone', scheme);
		const picker = page.getByRole('group', { name: 'Show one column' });
		const segments = picker.getByRole('button');
		await expect(segments).toHaveText(
			columns.map(([name, total]) => new RegExp(`^\\s*${total}[\\s\\S]*${name}`))
		);
		await expect(segments.nth(1)).toHaveAttribute('aria-pressed', 'true');
		for (const [name, total] of columns) {
			await segments.filter({ hasText: name }).click();
			await expect(segments.filter({ hasText: name })).toHaveAttribute('aria-pressed', 'true');
			await expect(column(page, name)).toBeVisible();
			await expect(page.locator('.hb-column').filter({ visible: true })).toHaveCount(1);
			await expect(titles(page, name)).toHaveCount(Math.min(total, 5));
			await noSidewaysScroll(page, 390);
		}
		const lightness = await backgroundLightness(page);
		if (scheme === 'light') expect(lightness).toBeGreaterThan(0.85);
		else expect(lightness).toBeLessThan(0.2);
	});
}

for (const size of ['desktop', 'phone'] as const)
	test(`a question leads Blocked and is answered in its side panel (${size})`, async ({ page }) => {
		const chats = await boardHome(page, size);
		await showColumn(page, 'Blocked');
		await expect(titles(page, 'Blocked')).toHaveText([
			'Pick the seed catalogue layout',
			'Connect the sample payment sandbox'
		]);
		const card = needCards(page);
		await expect(card).toContainText('Which layout should the catalogue open with?');
		await expect(card.getByRole('group', { name: 'Choose an answer' })).toHaveCount(0);
		const panel = await openAsk(page, 'garden-app');
		const bounds = (await panel.boundingBox())!;
		expect(Math.round(bounds.x + bounds.width)).toBe(sizes[size].width);
		expect(Math.round(bounds.height)).toBe(sizes[size].height);
		await panel.getByRole('button', { name: /^List/ }).click();
		await expect.poll(() => chats.length).toBe(1);
		expect(chats[0]).toMatchObject({
			kind: 'answer',
			agentId: 'garden-app',
			itemId: 'catalogue',
			question: 'Which layout should the catalogue open with?',
			text: 'List',
			option: 2
		});
		await expect(panel.getByRole('status')).toContainText('Answer sent · List');
		await expect(needCards(page)).toHaveCount(0);
		await noSidewaysScroll(page, sizes[size].width);
	});

test('the project filter and the search narrow every column', async ({ page }) => {
	await boardHome(page, 'desktop');
	const chips = page.getByRole('group', { name: 'Filter by project' });
	await expect(chips.getByRole('button')).toHaveText([
		/All projects\s*11/,
		/garden-app\s*9/,
		/recipe-site\s*2/
	]);
	const counts = page.locator('.hb-column-head .hb-count');
	await chips.getByRole('button', { name: /recipe-site/ }).click();
	await expect(counts).toHaveText(['1', '1', '0', '1 this week']);
	await chips.getByRole('button', { name: /All projects/ }).click();
	const search = page.getByRole('searchbox', { name: 'Search tasks' });
	await search.fill('CATALOGUE');
	await expect(counts).toHaveText(['0', '0', '1', '0 this week']);
	await expect(column(page, 'Done')).toContainText('No matching tasks');
	await search.fill('');
	await expect(counts).toHaveText(['7', '2', '2', '1 this week']);
});

test('a long column ends with Show N more', async ({ page }) => {
	await boardHome(page, 'desktop');
	await expect(titles(page, 'To do')).toHaveCount(5);
	const more = column(page, 'To do').getByRole('button', { name: 'Show 2 more', exact: true });
	await more.click();
	await expect(titles(page, 'To do')).toHaveCount(7);
	await expect(more).toHaveCount(0);
	await expect(column(page, 'To do')).toContainText('Queued #12');
	await expect(column(page, 'To do')).toContainText('Due passed');
});

for (const size of ['desktop', 'phone'] as const)
	test(`a card opens its pull request and notes, then gets focus back (${size})`, async ({
		page
	}) => {
		await boardHome(page, size);
		await showColumn(page, 'In progress');
		const trigger = column(page, 'In progress').getByRole('button', {
			name: 'Build the watering calendar'
		});
		await trigger.click();
		const panel = cardPanel(page);
		await expect(panel.getByRole('link', { name: 'View PR #42' })).toHaveAttribute(
			'href',
			pullLink
		);
		await expect(panel).toContainText('Calendar grid is ready for review.');
		await expect(panel).not.toContainText('watchdog');
		await expect(panel).toContainText('Opus 5.5');
		await noSidewaysScroll(page, sizes[size].width);
		await panel.getByRole('button', { name: 'Close' }).click();
		await expect(panel).toHaveCount(0);
		await expect(trigger).toBeFocused();
		await showColumn(page, 'Done');
		await expect(column(page, 'Done')).toContainText('Merged');
		await expect(column(page, 'Done').getByRole('link', { name: 'PR #7' })).toBeVisible();
	});

test('an older Mac says which tasks the board leaves out', async ({ page }) => {
	await boardHome(page, 'phone', 'dark', true);
	await expect(page.getByRole('status').filter({ hasText: 'tasks in motion' })).toContainText(
		/Done covers the last day.*Update Harness on your Mac/
	);
	await showColumn(page, 'Done');
	await expect(column(page, 'Done')).not.toContainText('this week');
	await noSidewaysScroll(page, 390);
});
