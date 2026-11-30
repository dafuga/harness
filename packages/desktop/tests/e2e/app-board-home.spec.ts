import type { TestInfo } from '@playwright/test';
import { measureLargeHomeBoard } from '../../../../test/support/measureLargeHomeBoard';
import { expect, test, type Page } from '../../../../test/support/browserTest';
import { sampleClock, sampleHome } from './app-board-sample';
import { projectFixture } from './ui-project-fixture';
import {
	appBoard,
	captureBoardState,
	emulatePhoneSafeArea,
	expectClearOfPhoneStatusBar,
	sent,
	type AppSurface
} from './app-board-fixture';

/** The Mac and iPhone Home as the board with the agents dock, over MOCK data. */
test.setTimeout(60000);
test.use({ timezoneId: 'Europe/Lisbon' });

const columns = [
	['Needs you', '3'],
	['To do', '7'],
	['In progress', '5'],
	['Waiting', '2'],
	['Done', '14 this week']
] as const;
const column = (page: Page, name: string) => page.getByRole('region', { name, exact: true });

async function noSidewaysScroll(page: Page) {
	const [wide, view] = await page.evaluate(() => [
		document.documentElement.scrollWidth,
		document.documentElement.clientWidth
	]);
	expect(wide).toBeLessThanOrEqual(view);
}

/** A finger moving sideways across the cards. */
async function swipe(page: Page, from: number, to: number) {
	const cards = page.locator('.hb-columns');
	const box = (await cards.boundingBox())!;
	for (const [type, x] of [
		['pointerdown', from],
		['pointerup', to]
	] as const)
		await cards.dispatchEvent(type, {
			pointerId: 7,
			pointerType: 'touch',
			isPrimary: true,
			clientX: x,
			clientY: box.y + 40,
			bubbles: true
		});
}

const tasks = (page: Page, surface: AppSurface) =>
	page
		.getByRole('navigation', { name: surface === 'phone' ? 'Main tabs' : 'Pages' })
		.getByRole('button', { name: /^Tasks/ });

async function ready(page: Page, surface: AppSurface) {
	await tasks(page, surface).click();
	/** The first page of a run waits for the preview server to compile the app. */
	await expect(page.locator('.hb-card[data-needs]')).toHaveCount(3, { timeout: 30_000 });
	await expect(page.getByRole('button', { name: 'Agents, 3 have questions' })).toBeVisible();
	await expect(page.locator('[data-mock-badge]')).toHaveText('MOCK DATA');
	await expect(page.locator('[data-surface]')).toHaveAttribute('data-surface', surface);
	await noSidewaysScroll(page);
}

for (const scheme of ['light', 'dark'] as const) {
	test(`the Mac app Tasks board has five columns and the dock (${scheme})`, async ({
		page
	}) => {
		await appBoard(page, 'mac', { scheme });
		await ready(page, 'mac');
		const boxes = [];
		for (const [name, count] of columns) {
			await expect(column(page, name).locator('.hb-column-head .hb-count')).toHaveText(count);
			boxes.push((await column(page, name).boundingBox())!);
		}
		expect(new Set(boxes.map((box) => Math.round(box.y))).size).toBe(1);
		await expect(column(page, 'Needs you').locator('.hb-card[data-needs]')).toHaveCount(3);
		const strip = page.getByRole('region', { name: 'Overall numbers' });
		for (const text of ['Primary Mac', 'Overloaded', 'Offline', '64% left', '22% left'])
			await expect(strip).toContainText(text);
		await expect(page.locator('.hb-card input, .hb-card textarea')).toHaveCount(0);
	});

	test(`the iPhone Tasks board shows one column at a time above a dock bar (${scheme})`, async ({
		page
	}, info) => {
		await appBoard(page, 'phone', { scheme });
		await ready(page, 'phone');
		await emulatePhoneSafeArea(page);
		await captureBoardState(page, info, 'board');
		await expectClearOfPhoneStatusBar(page.getByRole('heading', { name: 'Tasks', exact: true }));
		/** An open question is what the phone opens on. */
		await expect(column(page, 'Needs you')).toBeVisible();
		await expect(column(page, 'In progress')).toBeHidden();
		await page.getByRole('group', { name: 'Show one column' }).getByText('Waiting').click();
		await expect(column(page, 'Waiting').locator('.hb-card')).toHaveCount(2);
		await expect(column(page, 'Needs you')).toBeHidden();
		await column(page, 'Waiting').locator('.hb-open').first().click();
		const detail = page.getByRole('dialog').filter({ has: page.locator('.hb-detail') });
		const close = detail.getByRole('button', { name: 'Close viewer', exact: true });
		await expect(detail).toBeVisible();
		await captureBoardState(page, info, 'task-detail');
		await expectClearOfPhoneStatusBar(detail.getByRole('heading', { level: 2 }).first());
		await expectClearOfPhoneStatusBar(close);
		await close.click();
		const bar = (await page.getByRole('button', { name: /^Agents,/ }).boundingBox())!;
		expect(bar.width).toBeGreaterThan(300);
		await noSidewaysScroll(page);
		await page.goto('/settings');
		const settings = page.getByRole('heading', { name: 'Settings', exact: true });
		await expect(settings).toBeVisible();
		await captureBoardState(page, info, 'settings');
		await expectClearOfPhoneStatusBar(page.getByRole('link', { name: 'Back to home' }));
		await expectClearOfPhoneStatusBar(settings);
	});
}

test('a swipe moves the iPhone to the next column and back, and stops at the ends', async ({
	page
}) => {
	await appBoard(page, 'phone');
	await ready(page, 'phone');
	await swipe(page, 320, 80);
	await expect(column(page, 'To do')).toBeVisible();
	await swipe(page, 80, 320);
	await expect(column(page, 'Needs you')).toBeVisible();
	await swipe(page, 80, 320);
	await expect(column(page, 'Needs you')).toBeVisible();
});

for (const surface of ['mac', 'phone'] as const)
	test(`an answer is chosen in the card's panel and sent once (${surface})`, async ({
		page
	}, info) => {
		await appBoard(page, surface);
		await ready(page, surface);
		if (surface === 'phone') await emulatePhoneSafeArea(page);
		await column(page, 'Needs you').getByRole('button', { name: 'Answer' }).first().click();
		const panel = page.getByRole('dialog').filter({ hasText: 'Design canvas viewer' });
		await expect(panel.getByRole('heading', { level: 2 })).toBeVisible();
		await captureBoardState(page, info, `item-detail-${surface}`);
		if (surface === 'phone') {
			await expectClearOfPhoneStatusBar(panel.getByRole('heading', { level: 2 }));
			await expectClearOfPhoneStatusBar(panel.getByRole('button', { name: 'Close viewer' }));
		}
		await panel.getByRole('button', { name: /Grid of screens/ }).click();
		await expect.poll(async () => (await sent(page)).length).toBe(1);
		expect(JSON.stringify(await sent(page))).toContain('canvas');
	});

async function checkPhoneAgentsTabChat(page: Page, info: TestInfo) {
	const tabs = page.getByRole('navigation', { name: 'Main tabs' });
	await tabs.getByRole('button', { name: 'Agents', exact: true }).click();
	await page.getByRole('button', { name: /^Open chat with / }).first().click();
	const chat = page.getByRole('complementary', { name: / chat$/ });
	await expect(chat).toBeVisible();
	await captureBoardState(page, info, 'agents-tab-chat');
	await expectClearOfPhoneStatusBar(chat.getByRole('heading', { level: 2 }));
	await expectClearOfPhoneStatusBar(chat.getByRole('button', { name: /^Close / }));
}

for (const surface of ['mac', 'phone'] as const)
	test(`the dock lists agents with a question first and opens their chat (${surface})`, async ({
		page
	}, info) => {
		await appBoard(page, surface);
		await ready(page, surface);
		if (surface === 'phone') await emulatePhoneSafeArea(page);
		await page.getByRole('button', { name: /^Agents,/ }).click();
		const dock = page.getByRole('dialog', { name: 'Agents' });
		await expect(dock.getByRole('heading', { name: 'Have a question for you' })).toBeVisible();
		await captureBoardState(page, info, `agents-${surface}`);
		if (surface === 'phone')
			await expectClearOfPhoneStatusBar(dock.getByRole('heading', { level: 2 }));
		await dock
			.getByRole('button', { name: /Harness/ })
			.first()
			.click();
		const chat = page.getByRole('dialog', { name: /Chat with Harness/ });
		await expect(chat).toContainText('Which layout should it open with?');
		await captureBoardState(page, info, `chat-${surface}`);
		if (surface === 'phone')
			await expectClearOfPhoneStatusBar(chat.getByRole('heading', { level: 2 }));
		await chat.getByRole('textbox').fill('Show the grid first.');
		await chat.getByRole('button', { name: /Send/ }).click();
		await expect.poll(async () => JSON.stringify(await sent(page))).toContain('grid first');
		if (surface === 'phone') {
			await page.reload();
			await emulatePhoneSafeArea(page);
			await checkPhoneAgentsTabChat(page, info);
		}
	});

test('the dock follows the Mac app to its other pages', async ({ page }) => {
	await appBoard(page, 'mac');
	await ready(page, 'mac');
	await page.goto('/tracker?view=work');
	await expect(page.getByRole('button', { name: 'Agents, 3 have questions' })).toBeVisible();
});

test('the Projects page of the Mac app still opens and creates projects', async ({ page }) => {
	await appBoard(page, 'mac');
	await ready(page, 'mac');
	await page.getByRole('navigation', { name: 'Pages' }).getByText('Projects').click();
	const projects = page.getByRole('dialog', { name: 'Projects' });
	for (const name of ['Open project', 'New project'])
		await expect(projects.getByRole('button', { name })).toBeVisible();
	await expect(projects.getByRole('link', { name: 'Project Overview' })).toBeVisible();
	await expect(projects.getByRole('button', { name: 'Open Alpha' })).toBeVisible();
});

test('an iPhone that has not reached its Mac keeps the connection screen, with no board or dock', async ({
	page
}) => {
	await appBoard(page, 'phone', { state: 'unpaired' });
	await expect(page.getByText(/Signed in with Google/)).toBeVisible();
	await expect(page.locator('.hb-board')).toHaveCount(0);
	await expect(page.locator('.hd-launch')).toHaveCount(0);
});

test('a Mac that cannot be read says so instead of showing an empty board as current', async ({
	page
}) => {
	await appBoard(page, 'mac', { answers: false });
	await expect(page.getByText('The tasks on this Mac could not be read')).toBeVisible();
	await expect(page.locator('.hd-launch')).toHaveCount(0);
});

for (const surface of ['mac', 'phone'] as const)
	test(`a project's own agent button stays clear of the dock (${surface})`, async ({ page }) => {
		await appBoard(page, surface);
		await ready(page, surface);
		await page.getByRole('navigation', { name: 'Pages' }).getByText('Projects').click();
		await page.getByRole('button', { name: 'Open Alpha' }).click();
		const bubble = page.locator('.workspace .floating-chat-bubble');
		await expect(bubble).toBeVisible();
		const [own, dock] = [
			(await bubble.boundingBox())!,
			(await page.locator('.hd-launch').boundingBox())!
		];
		expect(own.y + own.height).toBeLessThanOrEqual(dock.y);
		await bubble.click();
	});

test('the Mac Home mounts a bounded window of a 1,202-card column', async ({ page }) => {
	await projectFixture(page);
	await page.clock.setFixedTime(sampleClock);
	await page.addInitScript((home) => {
		const { harness } = window as unknown as { harness: object };
		Object.assign(harness, {
			homeSnapshot: async () => home,
			hostedStatus: async () => ({
				configured: true,
				state: 'signed-in',
				actor: { id: 'google:mock', name: 'Owner', email: 'owner@example.invalid' }
			})
		});
	}, sampleHome(1195));
	await page.goto('/');
	await tasks(page, 'mac').click();
	await measureLargeHomeBoard(page, 'mac-renderer');
});
