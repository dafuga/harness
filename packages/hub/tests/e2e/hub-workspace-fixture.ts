import { hubHomeFixture } from './hub-home-fixture';
import type { HomeFixture } from './hub-home-fixture.types';
import type { Page, Locator } from '@playwright/test';
import { expect } from '../../../../test/support/browserTest';
import type { PersonalWorkspaceSnapshot } from '../../../reports/src/components/projects-sessions/hub-home/hubPersonalWorkspace.types';

const liveWorkspace = {
	mock: false,
	scope: 'both',
	agents: [],
	drafts: [],
	replyTasks: [],
	reminders: [],
	calendarItems: [],
	chess: null
} satisfies PersonalWorkspaceSnapshot;

export async function liveWorkspaceFixture(page: Page) {
	await page.route('**/api/hub-personal', (route) => route.fulfill({ json: liveWorkspace }));
}

export async function workspaceDialog(page: Page, name: 'Projects' | 'Scheduled' | 'Plans') {
	const desktop = page.getByRole('navigation', { name: 'Pages' });
	const phone = page.getByRole('navigation', { name: 'Main tabs' });
	await expect(desktop.or(phone)).toBeVisible();
	const navigation = (await desktop.isVisible()) ? desktop : phone;
	if (navigation === phone) await phone.getByText('More', { exact: true }).click();
	await navigation.getByRole('button', { name, exact: true }).click();
	const opener = page.getByRole('button', { name: `Open ${name.toLowerCase()}`, exact: true });
	await opener.click();
	return opener;
}

/** The Plans dialog can open its assigned agent's conversation. */
export async function discussPlan(page: Page, fixture: HomeFixture) {
	await workspaceDialog(page, 'Plans');
	await page
		.getByRole('dialog', { name: 'Plans', exact: true })
		.locator('.hh-plan')
		.filter({ hasText: fixture.snapshot.plans[0].title })
		.getByRole('button', { name: 'Discuss', exact: true })
		.click();
}

export async function openTasks(page: Page) {
	await page
		.getByRole('navigation')
		.getByRole('button', { name: /^Tasks(?: \d+)?$/ })
		.click();
	// The phone puts the page heading in the banner, desktop in main.
	await expect(page.getByRole('heading', { name: 'Tasks', exact: true })).toBeVisible();
}

export async function workspacePage(
	page: Page,
	name: 'Agents' | 'Plans' | 'Projects' | 'Schedules' | 'Settings'
) {
	const tabs = page.getByRole('navigation', { name: 'Main tabs' });
	await expect(page.getByRole('navigation', { name: /^(Pages|Main tabs)$/ })).toBeVisible();
	if (name !== 'Agents' && name !== 'Schedules' && (await tabs.isVisible()))
		await tabs.getByText('More', { exact: true }).click();
	await page.getByRole('navigation').getByRole('button', { name, exact: true }).click();
	await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
}

export async function openDialog(page: Page, title: 'Quota' | 'Projects') {
	if (title === 'Quota') {
		await page.getByRole('button', { name: /^Quota,/ }).click();
	} else {
		await workspacePage(page, 'Projects');
		await page.getByRole('button', { name: 'Overview', exact: true }).click();
	}
	const dialog = page.getByRole('dialog', { name: title, exact: true });
	await expect(dialog).toBeVisible();
	return dialog;
}

export async function closeDialog(page: Page) {
	await page.keyboard.press('Escape');
	await expect(page.getByRole('dialog')).toHaveCount(0);
}

export async function openChiefDetails(page: Page) {
	await workspacePage(page, 'Agents');
	const opener = page.getByRole('button', { name: 'Details for Chief of Staff', exact: true });
	await opener.click();
	return opener;
}

export async function discussPlanCard(page: Page, fixture: HomeFixture) {
	await workspacePage(page, 'Plans');
	const title = fixture.snapshot.plans[0].title;
	const card = page
		.getByRole('region', { name: 'Plans' })
		.getByRole('button')
		.filter({ hasText: title });
	await card.click();
	const plan = page.getByRole('dialog', { name: title });
	await expect(plan).toBeVisible();
	const discuss = plan.getByRole('button', { name: 'Discuss', exact: true });
	await expect(discuss).toBeVisible();
	await discuss.click();
	return card;
}

/** The page never scrolls sideways; a phone shows one board column, wider screens all five. */
export async function fit(page: Page, width: number) {
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
		width
	);
	const shown = page.locator('.hb-column').filter({ visible: true });
	await expect(shown).toHaveCount(width === 390 ? 1 : 5);
}

export async function checkContrast(label: Locator) {
	const ratio = await label.evaluate((element) => {
		const luminance = (css: string) => {
			const channels = css
				.match(/\d+/g)!
				.slice(0, 3)
				.map((value) => {
					const c = Number(value) / 255;
					return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
				});
			return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
		};
		const foreground = luminance(getComputedStyle(element).color);
		for (let node: Element | null = element; node; node = node.parentElement) {
			const color = getComputedStyle(node).backgroundColor;
			if (!color.startsWith('rgb(')) continue;
			const background = luminance(color);
			return (Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05);
		}
		throw Error('Expected an opaque surface');
	});
	expect(ratio).toBeGreaterThanOrEqual(4.5);
}

export async function home(page: Page, mode: 'default' | 'busy' | 'empty', width = 1440) {
	await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
	await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
	const fixture = await hubHomeFixture(page, mode);
	if (mode === 'default') {
		const chief = fixture.snapshot.agents.find((agent) => agent.id === 'cos');
		if (!chief?.itemId) throw new Error('Expected an assigned Chief of Staff session');
		fixture.snapshot.plans[0].id = chief.itemId;
	}
	// The shell reads the session and weekly limits by provider ID.
	for (const subscription of fixture.snapshot.providers.quota ?? []) {
		subscription.limits[0].id = 'session';
		subscription.limits[1].id = 'weekly';
	}
	await page.goto('/');
	await openTasks(page);
	return fixture;
}

export async function quotaDetails(page: Page) {
	await workspacePage(page, 'Settings');
	return page.locator('[data-harness-component="settings-page"]');
}

export async function checkTaskActions(page: Page, width: number, height: number) {
	await page.setViewportSize({ width, height });
	const composer = page.locator('.opus-tasks .duet-composer:not(.reply)');
	await expect(composer).toHaveCount(0);
	await page.evaluate(async () => {
		await document.fonts.ready;
		await Promise.all(Array.from(document.images, (image) => image.decode()));
	});
	const actions = page.locator(
		'.oh-actions button:visible, .hd-launch:visible, .hx-feedback-trigger:visible'
	);
	await expect(actions).toHaveCount(2);
	const tabs = page.locator('.hs-tabbar');
	const bottom = (await tabs.boundingBox())?.y ?? height;
	for (const button of await actions.all()) {
		const bounds = (await button.boundingBox())!;
		expect(bounds.y + bounds.height).toBeLessThanOrEqual(bottom);
		await expect(button).toBeInViewport({ ratio: 1 });
		await button.click({ trial: true });
	}
	await expect(page.locator('.hd-bar')).toBeHidden();
	await expect(page.locator('.hx-feedback-trigger')).toBeHidden();
	if (process.env.TASKS_DONE_SHOT_DIR)
		await page.screenshot({ path: `${process.env.TASKS_DONE_SHOT_DIR}/tasks-shell-${width}.png` });
}

export async function captureDecision(page: Page, width: number) {
	await page.evaluate(async () => {
		await document.fonts.ready;
		await Promise.all(
			[...document.images].filter((i) => i.getClientRects().length).map((i) => i.decode())
		);
		await new Promise<void>((resolve) =>
			requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
		);
	});
	if (process.env.HOME_ROW_SHOTS)
		await page.screenshot({
			path: `${process.env.HOME_ROW_SHOTS}/home-${width}.png`,
			animations: 'disabled'
		});
}

export async function checkAnswerClearance(page: Page) {
	const buttons = page.getByRole('button', { name: 'Answer', exact: true });
	await expect(buttons).toHaveCount(2);
	const button = buttons.last();
	await button.evaluate((el) => el.scrollIntoView({ block: 'end', behavior: 'instant' }));
	const actions = (await page.locator('.oh-actions').boundingBox())!;
	const answer = (await button.boundingBox())!;
	expect(answer.y + answer.height).toBeLessThanOrEqual(actions.y - 6);
	await button.click({ trial: true });
}
