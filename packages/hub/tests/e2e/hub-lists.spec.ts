// @harness-uid u_w9f30xle2e
import { expect, test, type Page } from '../../../../test/support/browserTest';
import { chooseTheme } from '../../../../test/support/chooseTheme';
import { HubListsMockStore } from '../../src/lib/projects-sessions/HubListsMockStore';
import { PersonalMockStore } from '../../src/lib/projects-sessions/personalMockStore';
import type { HubListWireMutation } from '$reports/lib/projects-sessions/hub-home/hubLists.types';
import { hubHomeFixture } from './hub-home-fixture';

test.setTimeout(90_000);

async function mount(page: Page) {
	const lists = new HubListsMockStore();
	const personal = new PersonalMockStore();
	await page.route('**/api/hub-personal', (route) => {
		const body = route.request().method() === 'POST' ? route.request().postDataJSON() : null;
		if (body?.action === 'set-scope') personal.setScope(body.scope);
		return route.fulfill({ json: personal.snapshot() });
	});
	await page.route('**/api/hub-lists', async (route) => {
		if (route.request().method() === 'GET')
			return route.fulfill({ json: await lists.read('owner') });
		const { expectedRevision, ...action } = route.request().postDataJSON() as HubListWireMutation;
		return route.fulfill({ json: await lists.mutate('owner', action, expectedRevision) });
	});
	return lists;
}

const shown = (page: Page, selector: string) => page.locator(selector).locator('visible=true');
const named = (page: Page, name: string | RegExp) =>
	page.getByRole('button', { name, exact: true });
const box = (page: Page, name: string) => page.getByRole('checkbox', { name });
const row = (page: Page, name: string) => page.locator('.hl-item', { has: box(page, name) });
const doneBox = (page: Page, name: string) =>
	page.locator('[aria-labelledby="hd-done-title"]').getByRole('checkbox', { name });

/** Checks for sideways scroll, and saves a capture when TAKE_SCREENSHOT=true. */
async function settled(page: Page, name: string) {
	if (process.env.TAKE_SCREENSHOT === 'true') {
		await page.evaluate(async () => {
			await document.fonts.ready;
			const images = [...document.images].filter((image) => {
				const box = image.getBoundingClientRect();
				return box.width > 0 && box.height > 0 && box.top < innerHeight && box.bottom > 0;
			});
			await Promise.all(images.map((image) => image.decode()));
		});
		const path = `${process.env.SCREENSHOT_DIR ?? 'test-results/hub-lists'}/${name}.png`;
		await page.screenshot({ path, animations: 'disabled', fullPage: true });
	}
	const root = () => document.documentElement.scrollWidth - document.documentElement.clientWidth;
	expect(await page.evaluate(root)).toBeLessThanOrEqual(0);
}

/** On a phone, pages beyond the tabs sit under More, and an open list hides the tabs. */
async function goTo(page: Page, id: string) {
	const phone = page.viewportSize()!.width < 700;
	const nav = page.locator(phone ? '.hs-tabbar' : '.hs-sidebar');
	if (phone) {
		await expect(page.locator('.hs-tabbar, .hd-back').first()).toBeVisible();
		if (!(await nav.count())) await named(page, 'Back to Lists').click();
		if (['lists', 'projects'].includes(id)) await nav.getByLabel('More', { exact: true }).click();
	}
	await nav.locator(`[data-page="${id}"]`).click();
}

async function openList(page: Page, name = 'E2E work') {
	await goTo(page, 'lists');
	await page.getByRole('button', { name: new RegExp(name) }).click();
}

async function tick(page: Page, ...names: string[]) {
	for (const name of names) {
		await box(page, name).click();
		await expect(doneBox(page, name)).toBeVisible();
	}
}

const scope = (page: Page, name: string) =>
	shown(page, '[role="group"][aria-label="Show work, personal or both"]')
		.getByRole('button', { name, exact: true })
		.click();
async function createList(page: Page, area: 'Work' | 'Personal', name: string) {
	await goTo(page, 'lists');
	await scope(page, area);
	await named(page, 'New list').first().click();
	const dialog = page.getByRole('dialog', { name: 'New list' });
	await dialog.getByRole('textbox').first().fill(name);
	await dialog.getByRole('button', { name: 'Create list' }).click();
	await expect(page.getByRole('textbox', { name: 'Add an item' })).toBeFocused();
}

/** Five items: Enter, the Add button, and one three-line paste. */
async function addItems(page: Page) {
	const field = page.getByRole('textbox', { name: 'Add an item' });
	for (const [text, last] of [
		['Alpha', 'Alpha'],
		['Bravo', 'Bravo'],
		['Charlie\nDelta\nEcho', 'Echo']
	]) {
		await field.fill(text);
		if (last === 'Bravo') await named(page, 'Add').click();
		else await field.press('Enter');
		await expect(box(page, last)).toBeVisible();
	}
	// Nothing may sit on either edge of Add, such as the phone tabs or the Agents dock.
	const covered = await named(page, 'Add').evaluate((button) => {
		const { x, width, top, bottom } = button.getBoundingClientRect();
		const hit = (y: number) => document.elementFromPoint(x + width / 2, y);
		return [top + 3, bottom - 3].filter((y) => hit(y) !== button);
	});
	expect(covered).toEqual([]);
}

const todo = (page: Page) =>
	page
		.locator('[aria-labelledby="hd-todo-title"]')
		.getByRole('checkbox')
		.evaluateAll((boxes) => boxes.map((item) => item.getAttribute('aria-label')));
const order = (page: Page, ...names: string[]) => expect.poll(() => todo(page)).toEqual(names);

/** A native drag by mouse: a small first move starts it on the grip. */
async function dragRow(page: Page, from: string, to: string) {
	const start = (await row(page, from).locator('.hl-grip').boundingBox())!;
	const end = (await row(page, to).boundingBox())!;
	const [x, y] = [start.x + start.width / 2, start.y + start.height / 2];
	await page.mouse.move(x, y);
	await page.mouse.down();
	await page.mouse.move(x, y - 8, { steps: 4 });
	await page.mouse.move(x + 60, end.y + end.height / 2, { steps: 20 });
	await page.mouse.up();
}

/** Ticks two, undoes a third, edits, reorders by mouse and keys, deletes and restores. */
async function workTheList(page: Page) {
	await tick(page, 'Alpha', 'Bravo');
	await box(page, 'Charlie').click();
	await page.locator('.hl-undo').first().click();
	await expect(box(page, 'Charlie')).toHaveAttribute('aria-checked', 'false');
	await named(page, 'Edit Charlie').click();
	await page.getByRole('textbox', { name: 'Item text' }).fill('Charlie two');
	await page.getByRole('textbox', { name: 'Item text' }).press('Enter');
	await order(page, 'Charlie two', 'Delta', 'Echo');
	await dragRow(page, 'Echo', 'Charlie two');
	await order(page, 'Echo', 'Charlie two', 'Delta');
	await row(page, 'Echo').focus();
	await page.keyboard.press('Alt+ArrowDown');
	await order(page, 'Charlie two', 'Echo', 'Delta');
	await named(page, 'Delete Delta').dispatchEvent('click');
	await order(page, 'Charlie two', 'Echo');
	await page.locator('.hd-toast').getByRole('button', { name: 'Undo' }).click();
	await order(page, 'Charlie two', 'Echo', 'Delta');
}

/** Desktop has these controls beside the list; a phone has them in the Tracking dialog. */
async function saveTracking(page: Page, change: 'home' | 'date') {
	const phone = shown(page, '.hd-tracking');
	const onPhone = (await phone.count()) > 0;
	const home = page.getByRole('switch', { name: /Home/ }).locator('visible=true');
	if (change === 'home' && !onPhone) return home.click();
	if (onPhone) await phone.click();
	else await page.locator('[aria-labelledby="hd-tracking-title"] .hd-link').click();
	const dialog = page.locator('dialog[open]');
	if (change === 'home') await dialog.getByRole('switch', { name: /Home/ }).click();
	await dialog.getByRole('button', { name: 'Save date' }).click();
	await expect(dialog).toHaveCount(0);
}

async function scopesAndHome(page: Page, label: string) {
	const card = page.getByRole('button', { name: /E2E work/ });
	await goTo(page, 'home');
	await expect(card).toContainText('2 of 5');
	await settled(page, `home-${label}`);
	await goTo(page, 'lists');
	await scope(page, 'Personal');
	await expect(page.getByRole('button', { name: /E2E home/ })).toBeVisible();
	await expect(card).toHaveCount(0);
	await scope(page, 'Both');
	await expect(card).toBeVisible();
	await settled(page, `lists-both-${label}`);
	await openList(page);
	await saveTracking(page, 'home');
	await goTo(page, 'home');
	await expect(card).toHaveCount(0);
	await openList(page);
	await saveTracking(page, 'home');
	await tick(page, 'Charlie two');
	await goTo(page, 'home');
	await expect(card).toContainText('3 of 5');
}

async function dateTheList(page: Page) {
	await openList(page);
	await saveTracking(page, 'date');
	await goTo(page, 'reminders');
	await expect(shown(page, 'text=E2E work · 2 left').first()).toBeVisible();
}

async function reminders(page: Page, label: string) {
	const entries = page.getByText(/E2E work ·/);
	await dateTheList(page);
	const labels = await page
		.getByRole('button', { name: /^Mark .* done$/ })
		.evaluateAll((all) => all.map((item) => item.getAttribute('aria-label')));
	expect(labels.length).toBeGreaterThan(0);
	for (const text of labels) expect(text).toMatch(/ left done$/);
	await settled(page, `reminders-${label}`);
	// Reminders' Done clears the list's date.
	await shown(page, '[aria-label="Mark E2E work · 2 left done"]').first().click();
	await expect(entries).toHaveCount(0);
	// Dated again, ticking the last items completes the reminder.
	await dateTheList(page);
	await openList(page);
	await tick(page, 'Echo', 'Delta');
	await goTo(page, 'reminders');
	await expect(entries).toHaveCount(0);
}

/** The fake agent adds two items; the chat card undoes them. */
async function agentReceipt(page: Page, store: HubListsMockStore, label: string) {
	const count = async () =>
		(await store.read('owner')).lists.find((list) => list.id === 'groceries')!.items.length;
	await store.triggerFakeAgentAdd();
	const added = await count();
	await page.reload();
	await goTo(page, 'agents');
	await scope(page, 'Both');
	await page
		.getByRole('button', { name: /Family/ })
		.first()
		.click();
	const thread = page.locator('.hp-chat-thread');
	await expect(thread.getByText('Birthday candles').first()).toBeVisible();
	await settled(page, `chat-${label}`);
	await thread.getByRole('button', { name: 'Undo' }).last().click();
	await expect.poll(count).toBe(added - 2);
}

for (const [size, width, height] of [
	['desktop', 1440, 900],
	['phone', 390, 844]
] as const) {
	for (const scheme of ['light', 'dark'] as const) {
		test(`Lists acceptance in mock mode (${size}, ${scheme})`, async ({ page }) => {
			const label = `${size}-${scheme}`;
			await page.setViewportSize({ width, height });
			await chooseTheme(page, scheme);
			await page.emulateMedia({ reducedMotion: 'reduce' });
			await hubHomeFixture(page, 'default');
			const store = await mount(page);
			await page.goto('/');
			await expect(page.getByText('MOCK', { exact: true })).toBeVisible({ timeout: 15_000 });
			await createList(page, 'Personal', 'E2E home');
			await createList(page, 'Work', 'E2E work');
			await expect(page.locator('.hs-page-title')).toHaveCount(0);
			await addItems(page);
			await workTheList(page);
			await settled(page, `list-${label}`);
			if (size === 'phone') {
				const heading = page.getByRole('heading', { name: 'E2E work', exact: true });
				const title = await heading.boundingBox();
				const subtitle = await page.getByText(/^Work list · 5 items/).boundingBox();
				expect(subtitle!.y).toBeGreaterThanOrEqual(title!.y + title!.height);
				const back = await page.getByRole('button', { name: 'Back to Lists' }).boundingBox();
				const items = await page.getByRole('heading', { name: 'To do 3' }).boundingBox();
				expect(back?.x).toBe(items?.x);
				const titleLines = await heading.evaluate((element) => {
					const range = document.createRange();
					range.selectNodeContents(element);
					return range.getClientRects().length;
				});
				expect(titleLines).toBe(1);
			}
			await scopesAndHome(page, label);
			await reminders(page, label);
			await agentReceipt(page, store, label);
			await expect(page.getByText('MOCK', { exact: true })).toBeVisible();
		});
	}
}
