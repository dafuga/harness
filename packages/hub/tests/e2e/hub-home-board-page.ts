import { capture, captureNeedsYou } from './hub-home-capture';
import type { CapturePosition, HomeFixture } from './hub-home-fixture.types';
import { widget } from './hub-home-click-through';
import { expect, type Locator, type Page } from '../../../../test/support/browserTest';
import { boardClock, boardAnswer, workScope } from './hub-home-board-fixture';
import { hubHomeFixture } from './hub-home-fixture';
import { openTasks } from './hub-workspace-fixture';
import { linkedComputersFixture } from './linked-computers-fixture';
import { chooseTheme } from '../../../../test/support/chooseTheme';

export const chiefScope = { agentId: 'cos', itemId: 'cos', instanceId: 'cos', target: 'agent' };
export const sizes = { desktop: { width: 1440, height: 900 }, phone: { width: 390, height: 844 } };

export async function boardHome(
	page: Page,
	size: keyof typeof sizes,
	scheme: 'light' | 'dark' = 'dark',
	options: Parameters<typeof boardAnswer>[0] = {}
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
	await page.route('**/api/hub-personal', (route) => route.fulfill({ json: workScope }));
	const answer = boardAnswer(options);
	const chats: unknown[] = [];
	await linkedComputersFixture(page, answer, chats);
	await page.goto('/');
	await openTasks(page);
	await expect(choices(page)).toHaveCount(1 + (options.questions ?? 0));
	return chats;
}

export async function noSidewaysScroll(page: Page, width: number) {
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
		width
	);
}

export const columns = [
	['Needs you', 7],
	['To do', 0],
	['In progress', 2],
	['Waiting', 2],
	['Paused', 0],
	['Done', 1]
] as const;

export const taskColumn = (page: Page, name: (typeof columns)[number][0]) =>
	page.getByRole('region', { name, exact: true });

export const titles = (page: Page, name: (typeof columns)[number][0]) =>
	taskColumn(page, name).locator('article button.ttl');

async function boardLightness(page: Page) {
	return page.locator('[data-harness-component="tasks-page"]').evaluate((element) => {
		const canvas = document.createElement('canvas').getContext('2d')!;
		canvas.fillStyle = getComputedStyle(element).backgroundColor;
		canvas.fillRect(0, 0, 1, 1);
		const [r, g, b] = canvas.getImageData(0, 0, 1, 1).data;
		return (Math.max(r, g, b) + Math.min(r, g, b)) / 510;
	});
}

export const choices = (page: Page) =>
	taskColumn(page, 'Needs you').getByRole('button', { name: 'Choose', exact: true });

export async function navigate(page: Page, name: string) {
	const sidebar = page.getByRole('navigation', { name: 'Pages' });
	const tabs = page.getByRole('navigation', { name: 'Main tabs' });
	await expect(sidebar.or(tabs)).toBeVisible();
	const nav = (await sidebar.isVisible()) ? sidebar : tabs;
	if (nav === tabs && ['Plans', 'Projects', 'Settings'].includes(name))
		await tabs.getByText('More', { exact: true }).click();
	await nav.getByRole('button', { name, exact: true }).click();
}

export async function planDetail(page: Page, position: CapturePosition, fixture: HomeFixture) {
	const title = fixture.snapshot.plans[0].title;
	const list = page.getByRole('region', { name: 'Plans' });
	const opener = list.getByRole('button').filter({ hasText: title });
	await expect(opener).toBeVisible({ timeout: 3000 });
	await opener.click();
	const detail = page.getByRole('dialog', { name: title, exact: true });
	await expect(detail.getByText('Approved designs for the dashboard.')).toBeVisible();
	const image = detail.getByRole('img', { name: 'Dashboard mockup' });
	await expect(image).toBeVisible();
	await expect
		.poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth))
		.toBeGreaterThan(0);
	const canvas = detail.getByRole('link', { name: 'Dashboard design canvas' });
	await expect(canvas).toHaveAttribute('href', 'https://design.example.test/canvas');
	await expect(canvas).toHaveAttribute('target', '_blank');
	await capture(page, position, 'all-plans-detail');
	await page.keyboard.press('Escape');
	await expect(list).toBeVisible();
	await expect(opener).toBeFocused();
}

export async function scheduledDialog(page: Page) {
	// The Schedules tab manages jobs. The scheduled deep link still offers item chat.
	await navigate(page, 'Schedules');
	const jobs = page.getByRole('button', { name: 'Repeating jobs' });
	await jobs.click();
	await expect(jobs).toHaveAttribute('aria-pressed', 'true');
	await page.goto('/?page=scheduled');
	const opener = page.getByRole('button', { name: 'Open scheduled', exact: true });
	await opener.click();
	return opener;
}

export async function sendRun(page: Page, position: CapturePosition, fixture: HomeFixture) {
	const run = fixture.snapshot.scheduled.find(({ source }) => source === 'tracker')!;
	const all = page.getByRole('button', { name: 'Open scheduled' });
	const list = page.getByRole('dialog', { name: 'Scheduled', exact: true });
	const opener = list.getByRole('button', { name: run.title, exact: true });
	await expect(opener).toBeVisible({ timeout: 3000 });
	await opener.click();
	const chat = widget(page);
	await expect(chat.getByLabel('Attached item')).toContainText(run.title);
	await capture(page, position, 'scheduled-chat');
	await chat.getByRole('textbox', { name: 'Message Chief of Staff' }).fill('Can we move this?');
	await chat.getByRole('button', { name: 'Send', exact: true }).click();
	await expect(chat.getByRole('status')).toHaveText('Queued for Tracker');
	expect(fixture.sent.at(-1)).toMatchObject({
		scope: chiefScope,
		text: expect.stringContaining(run.id)
	});
	expect(fixture.sent.at(-1)).toMatchObject({ text: expect.stringContaining('Can we move this?') });
	await page.keyboard.press('Escape');
	await expect(opener).toBeFocused();
	await page.keyboard.press('Escape');
	await expect(all).toBeFocused();
}

export async function checkBoard(page: Page, scheme: 'light' | 'dark') {
	await expect(titles(page, 'Done')).toContainText([
		'Failed retest · Publish the sample seed list'
	]);
	const lightness = await boardLightness(page);
	if (scheme === 'light') expect(lightness).toBeGreaterThan(0.85);
	else expect(lightness).toBeLessThan(0.2);
}

export const visibleColumns = (page: Page) =>
	page.locator('[data-harness-component="task-board"] section:visible');

export async function checkFit(page: Page, dialog: Locator) {
	await expect(dialog).toBeVisible();
	expect((await dialog.boundingBox())?.width).toBeLessThanOrEqual(page.viewportSize()!.width);
	expect(await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(
		true
	);
}

export async function showColumn(page: Page, name: (typeof columns)[number][0]) {
	const picker = page.getByRole('group', { name: 'Task columns' });
	if (await picker.isVisible()) await picker.getByRole('button').filter({ hasText: name }).click();
	const region = taskColumn(page, name);
	await expect(region).toBeVisible();
	return region;
}

export const panel = (page: Page) =>
	page.getByRole('complementary', { name: 'garden-app', exact: true });
export const search = (page: Page) => page.getByRole('searchbox', { name: 'Find a task' });

export async function checkAnswerPanel(
	trigger: Locator,
	panel: Locator,
	title: string,
	size: string
) {
	const page = trigger.page();
	const close = panel.getByRole('button', { name: 'Close', exact: true });
	const border = () => trigger.evaluate((e) => getComputedStyle(e).borderColor);
	const resting = await border();
	await trigger.hover();
	await expect.poll(border).not.toBe(resting);
	await page.mouse.down();
	await expect(trigger).not.toHaveCSS('transform', 'none');
	await page.mouse.up();
	await expect(panel).toBeVisible();
	await captureNeedsYou(page, `answer-panel-${size}`);
	const heading = panel.getByRole('heading', { name: title, exact: true });
	await expect(heading).toBeVisible();
	await expect.soft(heading).toHaveAttribute('title', title);
	await expect.soft(heading).toHaveCSS('-webkit-line-clamp', '2');
	await close.click();
	await expect(trigger).toBeFocused();
	await checkKeys(trigger, panel, close);
}

async function checkKeys(trigger: Locator, panel: Locator, close: Locator) {
	for (const key of ['Enter', 'Space']) {
		await trigger.press(key);
		await expect(panel).toBeVisible();
		await close.click();
		await expect(trigger).toBeFocused();
	}
}

// Exercise the stretched title button over non-button text even if the question preview is missing.
export async function clickCardText(card: Locator, question: string) {
	const preview = card.getByText(question, { exact: true });
	const text = (await preview.isVisible())
		? preview
		: card.getByText('Needs input', { exact: true });
	await text.evaluate((element) => element.scrollIntoView({ block: 'center' }));
	const bounds = (await text.boundingBox())!;
	await card.page().mouse.click(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
}
