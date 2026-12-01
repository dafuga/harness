import { expect, it } from 'vitest';
import { readProjectOverview } from '../../src/lib/projects-sessions/project-overview/readProjectOverview';
import { EXPECTED_SNAPSHOT } from './project-overview-expected';
import {
	NOW,
	SECRET_NOTE_TOKEN,
	TRACKER_ITEMS_URL,
	TRACKER_MACHINES_URL,
	TRACKER_RUNS_URL,
	TRACKER_STATUS_URL,
	jsonReply,
	syntheticTrackerFetch
} from './project-overview-fixtures';
import { syntheticItems } from './project-overview-item-fixtures';
import { syntheticMachines, syntheticRuns } from './project-overview-run-fixtures';
import { overviewSnapshotMaxBytes } from '../../src/lib/projects-sessions/project-overview/projectOverviewItems';

const FIXED_CALLS = [
	{
		url: TRACKER_ITEMS_URL,
		method: 'GET',
		redirect: 'error',
		cache: 'no-store',
		credentials: 'omit',
		headers: { accept: 'application/json' }
	},
	{
		url: TRACKER_MACHINES_URL,
		method: 'GET',
		redirect: 'error',
		cache: 'no-store',
		credentials: 'omit',
		headers: { accept: 'application/json' }
	},
	{
		url: TRACKER_RUNS_URL,
		method: 'GET',
		redirect: 'error',
		cache: 'no-store',
		credentials: 'omit',
		headers: { accept: 'application/json' }
	}
];

/** Each unavailable case replaces one read or adds a transport failure. */
const UNAVAILABLE_CASES: [string, Parameters<typeof syntheticTrackerFetch>[0]][] = [
	['network refusal', { items: () => Promise.reject(new TypeError('fetch failed')) }],
	['items HTTP 500', { items: () => new Response('down', { status: 500 }) }],
	[
		'redirect is not followed',
		{
			runs: () =>
				new Response(null, { status: 302, headers: { location: 'http://127.0.0.1:9/elsewhere' } })
		}
	],
	['malformed JSON', { machines: () => new Response('{"not": ', { status: 200 }) }],
	[
		'unknown item status',
		{
			items: jsonReply(
				syntheticItems().map((row, i) => (i === 0 ? { ...row, status: 'paused' } : row))
			)
		}
	],
	['unknown machine status', { machines: jsonReply([{ node: 'box', status: 'sleeping' }]) }],
	['runs not a list', { runs: jsonReply({ runs: syntheticRuns() }) }],
	['upstream never answers', { items: () => new Promise<Response>(() => {}) }]
];

async function expectNativeTrackerTransport(): Promise<void> {
	const native = syntheticTrackerFetch({ machines: () => new Response(null, { status: 404 }) });
	const snapshot = await readProjectOverview(native.fetcher, NOW);

	expect(JSON.parse(JSON.stringify(snapshot))).toStrictEqual(EXPECTED_SNAPSHOT);
	expect(native.calls.toSorted((a, b) => a.url.localeCompare(b.url))).toStrictEqual(
		[...FIXED_CALLS, { ...FIXED_CALLS[0], url: TRACKER_STATUS_URL }].toSorted((a, b) =>
			a.url.localeCompare(b.url)
		)
	);

	const malformed = syntheticTrackerFetch({
		machines: () => new Response(null, { status: 404 }),
		status: jsonReply({ machines: [{ node: 'box', status: 'sleeping' }] })
	});
	expect(await readProjectOverview(malformed.fetcher, NOW)).toStrictEqual({
		status: 'unavailable'
	});

	const failed = syntheticTrackerFetch({ machines: () => new Response(null, { status: 500 }) });
	expect(await readProjectOverview(failed.fetcher, NOW)).toStrictEqual({ status: 'unavailable' });
	expect(failed.calls.map(({ url }) => url)).not.toContain(TRACKER_STATUS_URL);
}

it('reads only fixed GET tracker operations, without redirects or credentials', async () => {
	const { fetcher, calls } = syntheticTrackerFetch();

	await readProjectOverview(fetcher, NOW);

	expect([...calls].sort((a, b) => a.url.localeCompare(b.url))).toStrictEqual(
		[...FIXED_CALLS].sort((a, b) => a.url.localeCompare(b.url))
	);

	await expectNativeTrackerTransport();
});

it('projects the synthetic tracker into the exact overview states', async () => {
	const { fetcher } = syntheticTrackerFetch();

	const snapshot = await readProjectOverview(fetcher, NOW);

	expect(JSON.parse(JSON.stringify(snapshot))).toStrictEqual(EXPECTED_SNAPSHOT);
});

it('gives the same snapshot when upstream order changes', async () => {
	const { fetcher } = syntheticTrackerFetch({
		items: jsonReply(syntheticItems().reverse()),
		runs: jsonReply(syntheticRuns().reverse()),
		machines: jsonReply(syntheticMachines().reverse())
	});

	const snapshot = await readProjectOverview(fetcher, NOW);

	expect(JSON.parse(JSON.stringify(snapshot))).toStrictEqual(EXPECTED_SNAPSHOT);
});

it('retains rows and stages when planning artifacts exceed the hosted snapshot budget', async () => {
	const planning = {
		artifacts: { detail: { summary: 'é'.repeat(10_000) } },
		promotions: []
	};
	const items = Array.from({ length: 16 }, (_, index) => ({
		id: `item-${index}`,
		agent: `project-${index}`,
		title: 'Review screen designs',
		status: 'in_progress',
		updated_at: '2026-11-20T18:41:00.000Z',
		stage: 'detail',
		planning
	}));
	const { fetcher } = syntheticTrackerFetch({ items: jsonReply(items) });
	const snapshot = await readProjectOverview(fetcher, NOW);
	expect(snapshot.status).toBe('ready');
	if (snapshot.status !== 'ready') throw new Error('Expected a ready overview');
	const rows = snapshot.projects.flatMap((card) => card.items);
	expect(rows).toHaveLength(items.length);
	expect(rows.every((row) => row.stage === 'detail')).toBe(true);
	expect(rows.at(0)?.planning).toEqual(planning);
	expect(rows.at(-1)?.planning).toBeUndefined();
	expect(Buffer.byteLength(JSON.stringify(snapshot))).toBeLessThanOrEqual(overviewSnapshotMaxBytes);
});

it('returns an empty ready snapshot when the tracker has no records', async () => {
	const { fetcher } = syntheticTrackerFetch({
		items: jsonReply([]),
		runs: jsonReply([]),
		machines: jsonReply([])
	});

	expect(await readProjectOverview(fetcher, NOW)).toStrictEqual({
		status: 'ready',
		projects: [],
		machines: [],
		liveSessions: 0
	});
});

it.each(UNAVAILABLE_CASES)(
	'is unavailable when %s',
	async (_name, overrides) => {
		const { fetcher } = syntheticTrackerFetch(overrides);

		expect(await readProjectOverview(fetcher, NOW)).toStrictEqual({ status: 'unavailable' });
	},
	5000
);

it('keeps secrets, deleted, sensitive and unmapped records out of the snapshot', async () => {
	const planning = {
		artifacts: {
			detail: { summary: `Review the design. ${SECRET_NOTE_TOKEN}` }
		},
		promotions: [{ stage: 'detail', by: 'fixture-planner', at: '2026-11-20T18:41:00.000Z' }]
	};
	const items = syntheticItems().map((row) => {
		if (row.id === 'a1') return { ...row, stage: 'detail', planning };
		if (row.sensitive || row.deleted || row.status === 'ignored') {
			return {
				...row,
				stage: 'detail',
				planning: { ...planning, artifacts: { detail: { summary: 'Private artifact' } } }
			};
		}
		return row;
	});
	const { fetcher } = syntheticTrackerFetch({ items: jsonReply(items) });

	const snapshot = await readProjectOverview(fetcher, NOW);
	const text = JSON.stringify(snapshot);

	expect(snapshot.status).toBe('ready');
	if (snapshot.status !== 'ready') throw new Error('Expected a ready overview');
	const selected = snapshot.projects.find(({ agent }) => agent === 'alpha-app')?.attention?.item;
	expect(selected?.stage).toBe('detail');
	expect(selected?.planning).toEqual({
		...planning,
		artifacts: { detail: { summary: 'Review the design. [redacted]' } }
	});
	const hidden = [SECRET_NOTE_TOKEN, 'example.invalid', 'wrong-project', 'secret thing'];
	for (const leak of [
		...hidden,
		'Private draft',
		'Deleted plan',
		'No project',
		'Private artifact'
	]) {
		expect(text).not.toContain(leak);
	}
});
