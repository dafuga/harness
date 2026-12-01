import type { Page } from '@playwright/test';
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

export async function openTasks(page: Page) {
	await page.getByRole('button', { name: /^Tasks(?: \d+)?$/ }).click();
}

/** The page never scrolls sideways; a phone shows one board column, wider screens all five. */
export async function fit(page: Page, width: number) {
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
		width
	);
	const shown = page.locator('.hb-column').filter({ visible: true });
	await expect(shown).toHaveCount(width === 390 ? 1 : 5);
}
