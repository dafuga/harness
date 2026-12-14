import { test } from 'vitest';
import { readProjectList } from '../../src/lib/projects-sessions/projects';
import { recordExampleCases } from '../support/recordExampleCases';
import { expect } from '../verificationExpect';

const now = Date.parse('2026-11-29T12:00:00.000Z');
const item = {
	id: 'item-1',
	title: 'Write docs',
	status: 'open',
	updated_at: '2026-11-28T12:00:00.000Z',
	agent: 'harness'
};

function trackerFetcher(agent: string): typeof fetch {
	return Object.assign(
		async (url: URL | RequestInfo) => {
			switch (String(url)) {
				case 'http://127.0.0.1:7701/items?status=all&limit=-1':
					return new Response(JSON.stringify([{ ...item, agent }]));
				case 'http://127.0.0.1:7701/runs?limit=500':
				case 'http://127.0.0.1:7701/machines':
					return new Response('[]');
				default:
					throw new Error(`Unexpected tracker URL: ${String(url)}`);
			}
		},
		{ preconnect() {} }
	);
}

test('Lists one ready project card from tracker items', async () => {
	const input = { agent: 'harness', now };
	const output = await readProjectList(trackerFetcher(input.agent), input.now);
	expect(output).toEqual({
		schema: 1,
		status: 'ready',
		projects: [
			{
				id: 'harness',
				title: 'harness',
				state: 'quiet',
				counts: { open: 1, in_progress: 0, blocked: 0, done: 0 }
			}
		]
	});
	recordExampleCases(
		{
			unitId: 'module.projects',
			symbol: 'readProjectList',
			state: 'lists-one-ready-project-card-from-tracker-items',
			evidence: 'examples-cases',
			file: 'lists-one-ready-project-card-from-tracker-items.json'
		},
		[{ name: 'one displayable tracker agent', input, output }]
	);
});

test('Returns empty when the only agent name is not displayable', async () => {
	const input = { agent: 'bad!agent', now };
	const output = await readProjectList(trackerFetcher(input.agent), input.now);
	expect(output).toEqual({ schema: 1, status: 'empty', projects: [] });
	recordExampleCases(
		{
			unitId: 'module.projects',
			symbol: 'readProjectList',
			state: 'returns-empty-when-only-agent-name-is-not-displayable',
			evidence: 'examples-cases',
			file: 'returns-empty-when-only-agent-name-is-not-displayable.json'
		},
		[{ name: 'invalid tracker agent display name', input, output }]
	);
});

test('Reads unavailable when the tracker fetch rejects', async () => {
	const input = { fetcher: 'rejects with refused', now };
	const fetcher: typeof fetch = Object.assign(() => Promise.reject(new Error('refused')), {
		preconnect() {}
	});
	const output = await readProjectList(fetcher, input.now);
	expect(output).toEqual({ schema: 1, status: 'unavailable', projects: [] });
	recordExampleCases(
		{
			unitId: 'module.projects',
			symbol: 'readProjectList',
			state: 'reads-unavailable-when-the-tracker-fetch-rejects',
			evidence: 'examples-cases',
			file: 'reads-unavailable-when-the-tracker-fetch-rejects.json'
		},
		[{ name: 'tracker fetch rejects', input, output }]
	);
});
