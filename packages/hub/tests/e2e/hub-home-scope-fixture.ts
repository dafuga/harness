import { mkdirSync } from 'node:fs';
import { expect, type Page } from '../../../../test/support/browserTest';
import type { HomeArea } from '../../../reports/src/lib/projects-sessions/hub-home/homeScope.types';
import { column } from './hub-home-click-through';
import { boardClock } from './hub-home-board-fixture';
import { boardHome, type sizes, type BoardAnswer } from './hub-home-board-page';

/**
 * Home for the Work, Personal or Both switch: made-up Tracker records that a synthetic linked Mac
 * answers with. One project, its question, its agent and one reminder are personal.
 */
export const personalProject = 'recipe-site';
const at = (hours: number) => new Date(boardClock + hours * 3_600_000).toISOString();
const columns = ['Needs you', 'To do', 'In progress', 'Waiting', 'Done'] as const;
/** What each choice shows: column counts, the two numbers at the top, agents and reminders. */
export const expected = {
	both: { counts: [2, 6, 2, 1, 1], sessions: 2, needs: 2, agents: 3, reminders: 2 },
	work: { counts: [1, 6, 1, 1, 0], sessions: 1, needs: 1, agents: 2, reminders: 1 },
	personal: { counts: [1, 0, 1, 0, 1], sessions: 1, needs: 1, agents: 1, reminders: 1 }
} as const;
export type Scope = keyof typeof expected;

/** The area is set on every row here, so this spec does not depend on how the Mac decides it. */
function withPersonalRows(answer: BoardAnswer): number {
	const area = (project: string): HomeArea => (project === personalProject ? 'personal' : 'work');
	const live = answer.liveOverview;
	for (const project of live.projects) project.area = area(project.agent);
	for (const card of live.board?.cards ?? []) card.area = area(card.project);
	for (const count of live.board?.counts ?? []) count.area = area(count.project);
	const [first] = answer.agents;
	answer.agents = [
		{ ...first, id: 'cos', name: 'Chief of Staff', area: 'work' },
		...answer.agents.map((agent) => ({ ...agent, area: area(agent.id) }))
	];
	answer.openAsks = [
		...(answer.openAsks ?? []).map((ask) => ({ ...ask, area: area(ask.agentId) })),
		{
			itemId: 'todo-recipe',
			agentId: personalProject,
			agentName: personalProject,
			area: 'personal',
			title: 'List the sample soup recipes',
			question: 'Which sample soup goes first?',
			options: [
				{ label: 'Leek', effect: 'Starts with the leek soup.', recommended: true },
				{ label: 'Tomato', effect: 'Starts with the tomato soup.' }
			],
			since: at(-1)
		}
	];
	const reminder = { repeats: null, updatedAt: at(-24) };
	answer.reminders = [
		{ ...reminder, itemId: 'r-work', title: 'Renew the sample sign-in', at: at(2), group: 'work' },
		{ ...reminder, itemId: 'r-home', title: 'Water the sample plant', at: at(3), group: 'personal' }
	];
	return expected.both.needs;
}

/** The Hub's own answer: the two projects are sessions the owner added, and the stored choice. */
export async function scopeHome(
	page: Page,
	size: keyof typeof sizes,
	scheme: 'light' | 'dark' = 'dark'
) {
	const hub = { scope: 'both' as Scope, saved: [] as unknown[], refuse: false, refused: 0 };
	await boardHome(page, size, scheme, {
		prepare: async (answer) => {
			await page.route('**/api/hub-home', (route) =>
				route.fulfill({
					json: {
						granted: true,
						snapshot: null,
						controlled: ['garden-app', personalProject],
						scope: hub.scope
					}
				})
			);
			await page.route('**/api/hub-home/scope', async (route) => {
				expect(route.request().method()).toBe('POST');
				if (hub.refuse) {
					hub.refused++;
					return route.fulfill({ status: 503, json: { error: 'unavailable' } });
				}
				const body = route.request().postDataJSON() as { scope: Scope };
				hub.saved.push(body);
				hub.scope = body.scope;
				return route.fulfill({ json: body });
			});
			return withPersonalRows(answer);
		}
	});
	return hub;
}

export const scopeSwitch = (page: Page) =>
	page.getByRole('group', { name: 'Show work, personal or both' });
export const part = (page: Page, name: 'Work' | 'Personal' | 'Both') =>
	scopeSwitch(page).getByRole('button', { name, exact: true });
const stat = (page: Page, label: string) =>
	page.locator('.hb-stat').filter({ hasText: label }).locator('.hb-number');
export const tags = (page: Page) => page.locator('.hs-tag').filter({ visible: true });
export const agentsRegion = (page: Page) =>
	page.getByRole('region', { name: 'Agents', exact: true });
export const reminders = (page: Page) => page.getByRole('region', { name: 'Upcoming reminders' });
export const dock = (page: Page) => page.getByRole('button', { name: /^Agents, / });

/** Every number on the page that follows the switch, for one choice. */
export async function expectScope(page: Page, scope: Scope, phone = false) {
	const want = expected[scope];
	for (const name of ['Work', 'Personal', 'Both'] as const)
		await expect(part(page, name)).toHaveAttribute(
			'aria-pressed',
			String(name.toLowerCase() === scope)
		);
	if (phone) {
		const segments = page.getByRole('group', { name: 'Show one column' }).getByRole('button');
		await expect(segments).toHaveText(
			columns.map((name, index) => new RegExp(`^\\s*${want.counts[index]}[\\s\\S]*${name}`))
		);
	} else {
		for (const [index, name] of columns.entries()) {
			await expect(column(page, name).locator('.hb-column-head .hb-count')).toHaveText(
				name === 'Done' ? `${want.counts[index]} this week` : String(want.counts[index])
			);
			await expect(column(page, name).locator('.hb-card')).toHaveCount(want.counts[index]);
		}
	}
	await expect(stat(page, 'Sessions')).toHaveText(String(want.sessions));
	await expect(stat(page, 'Need')).toHaveText(String(want.needs));
	await expect(agentsRegion(page).locator('.hh-agent-card')).toHaveCount(want.agents);
	await expect(agentsRegion(page).locator('.hh-section-count')).toHaveText(
		new RegExp(`^${want.agents}\\b`)
	);
	await expect(reminders(page).locator('.hh-reminder')).toHaveCount(want.reminders);
	await expect(reminders(page).locator('.hh-section-count')).toHaveText(
		`${want.reminders} in the next 14 days`
	);
}

/** The top of the page as it opens, then the agents and reminders under the board. */
export async function shot(page: Page, name: string) {
	if (process.env.TAKE_SCREENSHOT !== '1') return;
	const directory = '../../output/ct7cts-scope';
	mkdirSync(directory, { recursive: true });
	await page.screenshot({ path: `${directory}/${name}.png`, animations: 'disabled' });
	await reminders(page).scrollIntoViewIfNeeded();
	await page.screenshot({ path: `${directory}/${name}-lower.png`, animations: 'disabled' });
	await page.evaluate(() => scrollTo(0, 0));
}
