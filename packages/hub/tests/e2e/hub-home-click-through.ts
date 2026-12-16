import type { ColumnName } from './hub-home-click-through.types';
import { readFileSync } from 'node:fs';
import type { HomePlan } from '../../../reports/src/lib/projects-sessions/hub-home/hubHome.types';
import { expect, type Locator, type Page } from '../../../../test/support/browserTest';
import { workspaceDialog } from './hub-workspace-fixture';
import { capture, captureNeedsYou } from './hub-home-capture';
import type { CapturePosition, HomeFixture } from './hub-home-fixture.types';

export async function planClickThrough(
	page: Page,
	position: CapturePosition,
	fixture: HomeFixture
) {
	const plan = fixture.snapshot.plans[0];
	const all = await workspaceDialog(page, 'Plans');
	const list = page.getByRole('dialog', { name: 'Plans', exact: true });
	await checkPlan(
		page,
		position,
		list.getByRole('button', { name: plan.title, exact: true }),
		plan.title,
		'all-plans-detail'
	);
	await expect(list).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(all).toBeFocused();
}

async function checkPlan(
	page: Page,
	position: CapturePosition,
	opener: Locator,
	title: string,
	screen: string
) {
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
	await capture(page, position, screen);
	await page.keyboard.press('Escape');
	await expect(opener).toBeFocused();
}

export async function scheduledClickThrough(
	page: Page,
	position: CapturePosition,
	fixture: HomeFixture
) {
	const run = fixture.snapshot.scheduled.find(({ source }) => source === 'tracker')!;
	const all = await workspaceDialog(page, 'Scheduled');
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
		agentId: 'cos',
		itemId: 'cos',
		kind: 'message',
		text: expect.stringContaining(run.id)
	});
	expect(fixture.sent.at(-1)).toMatchObject({ text: expect.stringContaining('Can we move this?') });
	await page.keyboard.press('Escape');
	await expect(opener).toBeFocused();
	await page.keyboard.press('Escape');
	await expect(all).toBeFocused();
}

export async function planArtifacts(page: Page, plan?: HomePlan) {
	if (plan)
		Object.assign(plan, {
			stage: 'design',
			planning: {
				promotions: [],
				artifacts: {
					design: {
						summary: 'Approved designs for the dashboard.',
						pages: [
							{
								name: 'Dashboard',
								states: { ready: 'Shows the latest plan activity.' },
								links: [
									{
										kind: 'image',
										label: 'Dashboard mockup',
										url: 'https://design.example.test/dashboard.png'
									},
									{
										kind: 'link',
										label: 'Dashboard design canvas',
										url: 'https://design.example.test/canvas'
									}
								]
							}
						]
					}
				}
			}
		});
	await page.route('https://design.example.test/dashboard.png', (route) =>
		route.fulfill({
			contentType: 'image/png',
			body: readFileSync(new URL('../../static/icons/harness-512.png', import.meta.url))
		})
	);
}

export async function expectAnswerGrid(choices: Locator, phone: boolean) {
	const tiles = await choices.evaluateAll((buttons) =>
		buttons.map((button) => {
			const { x, y, width } = button.getBoundingClientRect();
			return { x, y, width: Math.round(width) };
		})
	);
	const [first, second] = tiles;
	expect.soft(second.y === first.y, 'Answer tiles share a row above phone widths').toBe(!phone);
	expect.soft(second.x === first.x, 'Phone answer tiles share a column').toBe(phone);
	expect
		.soft(
			tiles.map(({ width }) => width),
			'Answer tiles have equal widths'
		)
		.toEqual(tiles.map(() => first.width));
}

/** Inside the card's side panel the deploy confirm and the Other answer stay out of any list. */
export async function expectAnswerDialogs(
	page: Page,
	panel: Locator,
	screens: { confirm: string; other: string }
) {
	const approve = panel.getByRole('button', { name: /Approve Saturday/ });
	await approve.click();
	const confirmation = panel.getByRole('group', { name: 'Confirm this deploy answer' });
	await expect(confirmation.getByText('Approve Saturday 09:00', { exact: true })).toBeVisible();
	await captureNeedsYou(page, screens.confirm);
	await confirmation.getByRole('button', { name: 'Cancel' }).click();
	await expect(confirmation).toHaveCount(0);
	await expect(approve).toBeFocused();
	const other = panel.getByRole('button', { name: /^Other…/ });
	await other.click();
	const answer = page.getByRole('dialog', { name: 'Other answer' });
	await expect(answer.getByRole('textbox', { name: 'Your answer' })).toBeFocused();
	await expect(needsYou(page).locator('input, textarea, select, form')).toHaveCount(0);
	await captureNeedsYou(page, screens.other);
	await answer.getByRole('textbox', { name: 'Your answer' }).fill('Sunday instead.');
	await answer.getByRole('button', { name: 'Send answer' }).click();
	const written = answer.getByRole('group', { name: 'Confirm this deploy answer' });
	await expect(written.getByText('Sunday instead.', { exact: true })).toBeVisible();
	await expect(written.getByRole('button', { name: 'Edit' })).toBeFocused();
	await captureNeedsYou(page, `${screens.other}-confirm`);
	await written.getByRole('button', { name: 'Edit' }).click();
	await expect(answer.getByRole('textbox', { name: 'Your answer' })).toHaveValue('Sunday instead.');
	await page.keyboard.press('Escape');
	await expect(answer).toHaveCount(0);
	await expect(panel).toBeVisible();
	await expect(other).toBeFocused();
}

export const column = (page: Page, name: ColumnName) =>
	page.getByRole('region', { name, exact: true });
export const needsYou = (page: Page) => column(page, 'Needs you');
export const needCards = (page: Page) => needsYou(page).locator('.hb-card[data-needs]');
export const rowOf = (page: Page, project: string) => needCards(page).filter({ hasText: project });
export const widget = (page: Page) =>
	page.getByRole('dialog', { name: 'Chief of Staff', exact: true });
/** The open card's side panel, or its full-screen sheet on a phone. */
export const cardPanel = (page: Page) =>
	page.getByRole('dialog').filter({ has: page.locator('[data-harness-component="board-detail"]') });

/** A phone shows one column at a time, picked from the five-part switch. */
export async function showColumn(page: Page, name: ColumnName) {
	await expect(page.locator('.hb-columns')).toBeVisible({ timeout: 30000 });
	const picker = page.getByRole('group', { name: 'Show one column' });
	if (await picker.isVisible())
		await picker.getByRole('button', { name: new RegExp(name) }).click();
	await expect(column(page, name)).toBeVisible();
}

export async function openAsk(page: Page, project: string) {
	await showColumn(page, 'Needs you');
	await rowOf(page, project)
		.getByRole('button', { name: /^Answer / })
		.click();
	const panel = cardPanel(page);
	await expect(panel).toBeVisible();
	return panel;
}

export async function openBrowserViewer(page: Page, viewport: string) {
	const url = 'https://browser-viewer.novaylo.com/';
	const detail = await openAsk(page, 'Take over the MB2 browser?');
	await expect(detail).toContainText('Take over the MB2 browser?');
	await captureNeedsYou(page, `hub-browser-viewer-${viewport}`);
	const link = detail.getByRole('link', { name: 'Continue to browser viewer' });
	await expect(link).toHaveAttribute('href', url);
	await page.context().route(url, (route) => route.fulfill({ body: 'Synthetic viewer origin' }));
	const opened = page.context().waitForEvent('page');
	await link.click();
	const viewer = await opened;
	await expect(viewer).toHaveURL(url);
	await expect(viewer.locator('body')).toHaveText('Synthetic viewer origin');
	await viewer.close();
	await page.keyboard.press('Escape');
	await expect(detail).toBeHidden();
}

/** A card's question reaches Chief of Staff through its panel. */
export async function talk(page: Page, project: string) {
	const panel = await openAsk(page, project);
	await panel.getByRole('button', { name: 'Open chat', exact: true }).click();
}
