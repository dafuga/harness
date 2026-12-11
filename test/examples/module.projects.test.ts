import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { readProjectList } from '../../src/lib/projects-sessions/projects';

const NOW = Date.parse('2026-11-29T12:00:00.000Z');
const UPDATED = '2026-11-29T11:00:00.000Z';

function trackerItem(id: string, agent: string) {
	return { id, title: 'T', status: 'in_progress', agent, updated_at: UPDATED };
}

function trackerFetcher(items: unknown[]) {
	return (async (url: string | URL | Request) =>
		new Response(JSON.stringify(String(url).includes('/items') ? items : []))) as never;
}

test('ready rows: tracker cards become project rows with state and counts', async () => {
	const fetcher = trackerFetcher([trackerItem('i1', 'alpha')]);
	const result = await readProjectList(fetcher, NOW);
	expect(result).toEqual({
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
				name: 'one in-progress card becomes an active project row',
				input: { items: [trackerItem('i1', 'alpha')], now: NOW },
				output: result
			}
		]
	);
});

test('empty: no cards gives an empty list', async () => {
	const fetcher = trackerFetcher([]);
	const result = await readProjectList(fetcher, NOW);
	expect(result).toEqual({ schema: 1, status: 'empty', projects: [] });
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
				name: 'no tracker cards gives empty status',
				input: { items: [], now: NOW },
				output: result
			}
		]
	);
});

test('unavailable: a failed or malformed tracker read is unavailable', async () => {
	const thrown = await readProjectList(async () => {
		throw new Error('down');
	}, 0);
	const malformed = await readProjectList(async () => new Response('{}', { status: 200 }), 0);
	const expected = { schema: 1, status: 'unavailable', projects: [] };
	expect(thrown).toEqual(expected);
	expect(malformed).toEqual(expected);
	recordExampleCases(
		{
			unitId: 'module.projects',
			symbol: 'readProjectList',
			state: 'unavailable',
			evidence: 'examples-cases',
			file: 'unavailable.json'
		},
		[
			{ name: 'thrown fetch reads as unavailable', input: { failure: 'throw' }, output: thrown },
			{
				name: 'malformed body reads as unavailable',
				input: { failure: 'malformed' },
				output: malformed
			}
		]
	);
});

test('name-filter: agent names outside the display pattern are dropped', async () => {
	const agents = ['Good & co_1.x', '-bad', 'a/b', 'a'.repeat(81)];
	const items = agents.map((agent, index) => trackerItem(`i${index}`, agent));
	const result = await readProjectList(trackerFetcher(items), NOW);
	expect(result.status).toBe('ready');
	expect(result.projects.map(({ id }) => id)).toEqual(['Good & co_1.x']);

	const onlyBad = await readProjectList(trackerFetcher([trackerItem('b1', '-bad')]), NOW);
	expect(onlyBad).toEqual({ schema: 1, status: 'empty', projects: [] });
	recordExampleCases(
		{
			unitId: 'module.projects',
			symbol: 'readProjectList',
			state: 'name-filter',
			evidence: 'examples-cases',
			file: 'name-filter.json'
		},
		[
			{ name: 'only the valid display name survives', input: { agents }, output: result },
			{ name: 'only an invalid name gives empty', input: { agents: ['-bad'] }, output: onlyBad }
		]
	);
});
