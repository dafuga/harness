import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { readProjectList } from '../../src/lib/projects-sessions/projects';

const NOW = Date.parse('2026-11-29T12:00:00.000Z');
const UPDATED_AT = '2026-11-29T11:00:00.000Z';
const UNAVAILABLE = { schema: 1, status: 'unavailable', projects: [] };
const EMPTY = { schema: 1, status: 'empty', projects: [] };

/** Network-free tracker fake: /items returns the given records and every other GET returns []. */
function trackerFetch(items: unknown[]): typeof fetch {
	return (async (url: string | URL | Request) =>
		new Response(JSON.stringify(String(url).includes('/items') ? items : []))) as typeof fetch;
}

function trackerItem(id: string, agent: string) {
	return { id, title: 'T', status: 'in_progress', agent, updated_at: UPDATED_AT };
}

test('ready-rows: tracker cards become project rows with state and counts', async () => {
	const items = [trackerItem('i1', 'alpha')];
	const list = await readProjectList(trackerFetch(items), NOW);
	expect(list).toEqual({
		schema: 1,
		status: 'ready',
		projects: [
			{
				id: 'alpha',
				title: 'alpha',
				state: 'active',
				counts: { open: 0, in_progress: 1, blocked: 0, done: 0 }
			}
		]
	});
	recordExampleCases(
		{
			unitId: 'module.projects',
			symbol: 'readProjectList',
			state: 'ready-rows',
			evidence: 'examples-cases',
			file: 'ready-rows.json'
		},
		[
			{
				name: 'in-progress item becomes an active project row',
				input: { now: NOW, items },
				output: list
			}
		]
	);
});

test('empty: no cards gives an empty list', async () => {
	const list = await readProjectList(trackerFetch([]), NOW);
	expect(list).toEqual(EMPTY);
	recordExampleCases(
		{
			unitId: 'module.projects',
			symbol: 'readProjectList',
			state: 'empty',
			evidence: 'examples-cases',
			file: 'empty.json'
		},
		[
			{
				name: 'every tracker read returns an empty list',
				input: { now: NOW, items: [] },
				output: list
			}
		]
	);
});

test('unavailable: a failed or malformed tracker read is unavailable', async () => {
	const thrown = await readProjectList(
		(async () => {
			throw new Error('down');
		}) as unknown as typeof fetch,
		0
	);
	const malformed = await readProjectList(
		(async () => new Response('{}', { status: 200 })) as unknown as typeof fetch,
		0
	);
	expect(thrown).toEqual(UNAVAILABLE);
	expect(malformed).toEqual(UNAVAILABLE);
	recordExampleCases(
		{
			unitId: 'module.projects',
			symbol: 'readProjectList',
			state: 'unavailable',
			evidence: 'examples-cases',
			file: 'unavailable.json'
		},
		[
			{
				name: 'network failure reads as unavailable',
				input: { now: 0, failure: 'throw' },
				output: thrown
			},
			{
				name: 'non-list tracker body reads as unavailable',
				input: { now: 0, body: '{}' },
				output: malformed
			}
		]
	);
});

test('name-filter: agent names outside the display pattern are dropped', async () => {
	const agents = ['Good & co_1.x', '-bad', 'a/b', 'a'.repeat(81)];
	const items = agents.map((agent, index) => trackerItem(`i${index}`, agent));
	const filtered = await readProjectList(trackerFetch(items), NOW);
	const onlyBad = await readProjectList(trackerFetch([trackerItem('bad', '-bad')]), NOW);
	expect(filtered.status).toBe('ready');
	expect(filtered.projects.map(({ id }) => id)).toEqual(['Good & co_1.x']);
	expect(onlyBad).toEqual(EMPTY);
	recordExampleCases(
		{
			unitId: 'module.projects',
			symbol: 'readProjectList',
			state: 'name-filter',
			evidence: 'examples-cases',
			file: 'name-filter.json'
		},
		[
			{
				name: 'only the valid display name keeps its row',
				input: { now: NOW, agents },
				output: filtered
			},
			{
				name: 'a lone invalid name leaves no cards',
				input: { now: NOW, agents: ['-bad'] },
				output: onlyBad
			}
		]
	);
});
