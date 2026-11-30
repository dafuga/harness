import { expect, type Page } from '../../../../test/support/browserTest';
import { buildHomeLiveOverview } from '../../../reports/src/lib/projects-sessions/hub-home/homeLiveOverview';
import {
	buildHomeSnapshot,
	noProviders
} from '../../../reports/src/lib/projects-sessions/hub-home/homeTrackerProjection';
import { boardClock, boardSample, extraQuestions } from './hub-home-board-fixture';
import { hubHomeFixture } from './hub-home-fixture';
import { linkedComputersFixture } from './linked-computers-fixture';
import { chooseTheme } from '../../../../test/support/chooseTheme';

export type BoardAnswer = ReturnType<typeof buildHomeSnapshot> & {
	liveOverview: ReturnType<typeof buildHomeLiveOverview>;
};
/** Changes what the Mac answers before the page opens, and says how many questions it then shows. */
type BoardPrepare = ((answer: BoardAnswer) => Promise<number> | number) | undefined;

export const sizes = { desktop: { width: 1440, height: 900 }, phone: { width: 390, height: 844 } };
export async function boardHome(
	page: Page,
	size: keyof typeof sizes,
	scheme: 'light' | 'dark' = 'dark',
	{ older = false, questions = 0, extraTasks = 0, prepare = undefined as BoardPrepare } = {}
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
	sources.items.push(...extraQuestions(questions));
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
	// A spec changes the Mac's answer and adds its routes last, so they win over the ones above.
	const asked = (await prepare?.(answer)) ?? 1 + questions;
	await page.goto('/');
	await expect(page.locator('.hb-card[data-needs]')).toHaveCount(asked);
	return chats;
}

export async function noSidewaysScroll(page: Page, width: number) {
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
		width
	);
}
