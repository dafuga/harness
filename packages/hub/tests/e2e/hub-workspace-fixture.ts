import type { Page } from '@playwright/test';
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

export async function liveWorkspaceFixture(page: Page, { showMockBadge = false } = {}) {
	await page.route('**/api/hub-personal', (route) =>
		route.fulfill({ json: { ...liveWorkspace, mock: showMockBadge } })
	);
}

export async function openTasks(page: Page) {
	await page.getByRole('button', { name: /^Tasks(?: \d+)?$/ }).click();
}
