import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { readProjectOverview } from '../../packages/reports/src/lib/projects-sessions/project-overview/readProjectOverview';

function fixtureFetch(
	request: (input: Parameters<typeof fetch>[0]) => Promise<Response>
): typeof fetch {
	return Object.assign(request, {
		preconnect() {
			throw new Error('Unexpected preconnect in the Tracker read fixture');
		}
	});
}

test('Projects three valid empty source lists', async () => {
	const responses = [[], [], []];
	const calls: string[] = [];
	const fetcher = fixtureFetch(async (input) => {
		calls.push(String(input));
		return new Response(JSON.stringify(responses[calls.length - 1]));
	});
	const now = Date.parse('2026-11-29T12:00:00.000Z');
	const output = await readProjectOverview(fetcher, now);
	const expected = { status: 'ready', projects: [], machines: [], liveSessions: 0 };
	expect(output).toEqual(expected);
	expect(calls).toHaveLength(3);
	expect(calls).toEqual([
		'http://127.0.0.1:7701/items?status=all&limit=-1',
		'http://127.0.0.1:7701/runs?limit=500',
		'http://127.0.0.1:7701/machines'
	]);
	recordExampleCases(
		{
			unitId: 'reports.module.projects-sessions-project-overview-read-project-overview',
			symbol: 'readProjectOverview',
			state: 'projects-three-valid-empty-source-lists',
			evidence: 'examples-cases',
			file: 'projects-three-valid-empty-source-lists.json'
		},
		[
			{
				name: 'three empty Tracker lists produce a ready overview at the supplied time',
				input: { sources: { items: [], runs: [], machines: [] }, now },
				output
			}
		]
	);
});

test('Returns unavailable for a failed read', async () => {
	const calls: string[] = [];
	const fetcher = fixtureFetch(async (input) => {
		calls.push(String(input));
		throw new Error('simulated Tracker read failure');
	});
	const output = await readProjectOverview(fetcher, 1_795_958_400_000);
	expect(output).toEqual({ status: 'unavailable' });
	expect(calls).toEqual([
		'http://127.0.0.1:7701/items?status=all&limit=-1',
		'http://127.0.0.1:7701/runs?limit=500',
		'http://127.0.0.1:7701/machines'
	]);
	recordExampleCases(
		{
			unitId: 'reports.module.projects-sessions-project-overview-read-project-overview',
			symbol: 'readProjectOverview',
			state: 'returns-unavailable-for-a-failed-read',
			evidence: 'examples-cases',
			file: 'returns-unavailable-for-a-failed-read.json'
		},
		[
			{
				name: 'a rejected local read becomes unavailable',
				input: { urls: calls, failure: 'simulated rejection' },
				output
			}
		]
	);
});

test('Returns unavailable for malformed source records', async () => {
	const sources = [[{ id: 'item-without-required-fields' }], [], []];
	let reads = 0;
	const fetcher = fixtureFetch(async () => new Response(JSON.stringify(sources[reads++])));
	const output = await readProjectOverview(fetcher, 1_795_958_400_000);
	expect(output).toEqual({ status: 'unavailable' });
	expect(reads).toBe(3);
	recordExampleCases(
		{
			unitId: 'reports.module.projects-sessions-project-overview-read-project-overview',
			symbol: 'readProjectOverview',
			state: 'returns-unavailable-for-malformed-source-records',
			evidence: 'examples-cases',
			file: 'returns-unavailable-for-malformed-source-records.json'
		},
		[
			{
				name: 'a valid JSON item list missing required item fields becomes unavailable',
				input: { sources, now: 1_795_958_400_000 },
				output
			}
		]
	);
});
