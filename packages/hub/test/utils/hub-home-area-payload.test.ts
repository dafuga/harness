import { describe, expect, test } from 'vitest';
import { parseLinkedHome } from '../../src/routes/api/hub-home/homeLivePayload';
import { parseHomePayload } from '../../src/routes/api/hub-home/homePayload';
import { serveHubHome } from '../../src/routes/api/hub-home/homePolicy';
import { buildHomeLiveOverview } from '../../../reports/src/lib/projects-sessions/hub-home/homeLiveOverview';
import type { HomeLiveOverview } from '../../../reports/src/lib/projects-sessions/hub-home/homeLive.types';
import { boardNow, boardSources, item, run } from '../support/homeBoardSources';
import { agent, homeRequest, payload, sheets } from '../support/hubHomeFixture';
import { OTHER, overviewFixture } from '../support/trackerOverviewFixture';

const ask = {
	itemId: 'trip-1',
	agentId: 'dad',
	agentName: 'dad',
	title: 'Book a sample room',
	question: 'Book it?',
	options: [
		{ label: 'Yes', effect: 'Books it', recommended: true },
		{ label: 'No', effect: 'Leaves it' }
	],
	since: '2026-11-21T07:59:00.000Z'
};
const personal = { ...agent, id: 'dad', name: 'dad', itemId: 'trip-1', area: 'personal' };
const home = {
	...payload,
	agents: [{ ...agent, area: 'work' }, personal, { ...agent, id: 'older' }],
	openAsks: [
		{ ...ask, area: 'personal' },
		{ ...ask, itemId: 'older-1' }
	]
};

function liveOverview(): HomeLiveOverview {
	const sources = boardSources(
		[item('work1', { status: 'in_progress' }), item('home1', { agent: 'personal' })],
		[run(1, 'work1'), run(2, 'home1')]
	);
	const machines = [{ node: 'studio-mac', status: 'ok' as const }];
	return JSON.parse(JSON.stringify(buildHomeLiveOverview({ ...sources, machines }, boardNow)));
}
const linked = (overview: unknown) =>
	(parseLinkedHome({ ...home, liveOverview: overview }) as { liveOverview?: HomeLiveOverview })
		.liveOverview;

describe('the area a published Home carries', () => {
	test('agents and open asks keep their area; one from an older Mac has none', () => {
		const parsed = parseHomePayload(home);

		expect(parsed.agents.map((entry) => entry.area)).toEqual(['work', 'personal', undefined]);
		expect(parsed.openAsks!.map((entry) => entry.area)).toEqual(['personal', undefined]);
	});

	test('an area that is neither work nor personal is refused', () => {
		const shared = { ...personal, area: 'shared' };

		expect(() => parseHomePayload({ ...home, agents: [shared] })).toThrow();
		expect(() => parseHomePayload({ ...home, openAsks: [{ ...ask, area: 'both' }] })).toThrow();
		expect(() => parseHomePayload({ ...home, openAsks: [{ ...ask, area: null }] })).toThrow();
	});
});

describe('the area a linked Mac’s live overview carries', () => {
	test('projects, board cards, board counts and sessions arrive with their area', () => {
		const sent = liveOverview();
		const read = linked(sent)!;

		expect(read).toEqual(sent);
		expect(read.projects.map((project) => project.area).sort()).toEqual(['personal', 'work']);
		expect(read.board!.cards.map((card) => card.area).sort()).toEqual(['personal', 'work']);
		expect(read.board!.counts.map((count) => count.area).sort()).toEqual(['personal', 'work']);
		expect(read.machines[0].sessions!.map((session) => session.area).sort()).toEqual([
			'personal',
			'work'
		]);
	});

	test('a card with an unknown area drops the board, and a project with one the overview', () => {
		const card = liveOverview();
		card.board!.cards[0].area = 'shared' as never;
		expect(linked(card)!.board).toBeUndefined();
		expect(linked(card)!.projects).toHaveLength(2);

		const project = liveOverview();
		project.projects[0].area = 'shared' as never;
		expect(linked(project)).toBeUndefined();
	});
});

test('a published personal ask is read by its owner and by no other signed-in account', async () => {
	const { db, close } = await sheets();
	try {
		const fixture = overviewFixture();
		const serve = (request: Request) => serveHubHome(request, { ...fixture.homeDeps(), db });
		const bearer = await fixture.native();
		expect((await serve(homeRequest('PUT', { bearer }, '', home))).status).toBe(200);

		const owner = await serve(homeRequest('GET', { cookie: await fixture.browser() }));
		expect(await owner.json()).toMatchObject({
			granted: true,
			snapshot: { agents: [{ area: 'work' }, personal, {}], openAsks: [{ area: 'personal' }, {}] }
		});
		for (const session of [{ cookie: await fixture.browser(OTHER) }, {}]) {
			const denied = await serve(homeRequest('GET', session));
			expect(await denied.json()).toEqual({ granted: false, snapshot: null });
		}
	} finally {
		await close();
	}
});
