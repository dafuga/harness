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
