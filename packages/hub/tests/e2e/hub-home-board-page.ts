import { expect, type Page } from '../../../../test/support/browserTest';
import { buildHomeLiveOverview } from '../../../reports/src/lib/projects-sessions/hub-home/homeLiveOverview';
import type { PersonalWorkspaceSnapshot } from '../../../reports/src/components/projects-sessions/hub-home/hubPersonalWorkspace.types';
import {
	buildHomeSnapshot,
	noProviders
} from '../../../reports/src/lib/projects-sessions/hub-home/homeTrackerProjection';
import { boardClock, boardSample, extraQuestions } from './hub-home-board-fixture';
import { hubHomeFixture } from './hub-home-fixture';
import { column } from './hub-home-click-through';
import { openTasks } from './hub-workspace-fixture';
import { linkedComputersFixture } from './linked-computers-fixture';
import { chooseTheme } from '../../../../test/support/chooseTheme';
import type { CanaryAsk } from '../../../../scripts/needs-you-canary/canary.types';

export const sizes = { desktop: { width: 1440, height: 900 }, phone: { width: 390, height: 844 } };
const workScope: PersonalWorkspaceSnapshot = {
	mock: true,
	scope: 'work',
	agents: [],
	drafts: [],
	replyTasks: [],
	reminders: [],
	calendarItems: [],
	chess: null
};

export async function boardHome(
	page: Page,
	size: keyof typeof sizes,
	scheme: 'light' | 'dark' = 'dark',
	{
		older = false,
		questions = 0,
		extraTasks = 0,
		legacyAskTitle = '',
		recentCanary
	}: {
		older?: boolean;
		questions?: number;
		extraTasks?: number;
		legacyAskTitle?: string;
		recentCanary?: CanaryAsk;
	} = {}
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
	const sources = boardSample();
	if (legacyAskTitle) sources.items.find(({ id }) => id === 'catalogue')!.title = legacyAskTitle;
	sources.items.push(...extraQuestions(questions));
	if (recentCanary) {
		const item = sources.items.find(({ id }) => id === 'catalogue')!;
		Object.assign(item, {
			title: recentCanary.title,
			question: recentCanary.question,
			askedAt: new Date(boardClock).toISOString(),
			options: recentCanary.labels.map((label, index) => ({
				label,
				effect: 'Synthetic answer',
				...(index === recentCanary.expected % recentCanary.labels.length && { recommended: true })
			}))
		});
	}
	const template = sources.items[0];
	for (let index = 1; index <= extraTasks; index++) {
		sources.items.push({
			...template,
			id: `extra-${index}`,
			title: `Check sample bed ${index}`,
			due: undefined
		});
	}
	const liveOverview = buildHomeLiveOverview(sources, boardClock);
	if (older) delete liveOverview.board;
	const answer = { ...buildHomeSnapshot(sources, noProviders, boardClock), liveOverview };
	const chats: unknown[] = [];
	await linkedComputersFixture(page, answer, chats);
	await page.goto('/');
	await openTasks(page);
	await expect(page.locator('#hb-column-needs .hb-count')).toHaveText(String(1 + questions));
	return chats;
}

export async function noSidewaysScroll(page: Page, width: number) {
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
		width
	);
}

export const columns = [
	['Needs you', 1],
	['To do', 7],
	['In progress', 2],
	['Waiting', 1],
	['Done', 1]
] as const;

export const titles = (page: Page, name: (typeof columns)[number][0]) =>
	column(page, name).locator('.hb-open');
