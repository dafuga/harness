import { expect, test, vi } from 'vitest';
import { browserViewerUrl } from '../../../reports/src/lib/projects-sessions/hub-home/homeOpenAsks';
import { createHomeReads } from '../../../desktop/src/lib/development-tooling/desktop-initialization/tracker-overview-publisher/createHomeReads';
import { parseLinkedOpenAsks } from '../../src/routes/api/hub-home/linkedReadPayload';
import { trackerHiddenItems } from '../../../../src/utils/projects-sessions/trackerHiddenItems';
import type { TrackerHiddenRow } from '../../../../src/utils/projects-sessions/trackerHiddenItems.types';
import { recordedTracker } from '../support/recordedTracker';

const choices = [
	{ label: 'Yes', effect: 'Go on', recommended: true },
	{ label: 'No', effect: 'Stop' }
];

function trackerOf(count: number, change: Record<string, unknown> = {}) {
	const base = recordedTracker().items[0];
	const asked = Array.from({ length: count }, (_, index) => ({
		...base,
		id: `ask${index}`,
		agent: 'harness',
		status: 'blocked',
		sensitive: false,
		deleted: false,
		needs_daniel: true,
		resolved: false,
		question: `Invented question ${index}?`,
		options: choices,
		asked_at: new Date(Date.UTC(2026, 11, 1, 0, index)).toISOString(),
		...change
	}));
	return [...asked, { ...base, id: 'quiet', needs_daniel: false }];
}

function mac(items: unknown[] | Error) {
	const asked: string[] = [];
	const fetcher = (async (target: string | URL | Request) => {
		const { pathname, search } = new URL(String(target));
		asked.push(pathname + search);
		if (items instanceof Error) throw items;
		return Response.json(
			pathname === '/hidden-items' ? trackerHiddenItems(items as TrackerHiddenRow[]) : items
		);
	}) as typeof fetch;
	const read = createHomeReads(fetcher).homeOpenAsks;
	return {
		asked,
		read: async (input: object) => JSON.parse(JSON.stringify(await read({ ...input })))
	};
}

test('the Mac answers with its open questions only', async () => {
	const { asked, read } = mac(trackerOf(2));
	const answer = await read({ version: 1 });
	expect(Object.keys(answer).sort()).toEqual(['asks', 'readAt', 'status', 'total', 'version']);
	expect(asked).toEqual(['/items?flagged=1&limit=-1', '/hidden-items']);
	const parsed = parseLinkedOpenAsks(answer);
	expect(parsed).toMatchObject({ total: 2, unreadable: 0 });
	expect(parsed?.asks.map((ask) => ask.itemId)).toEqual(['ask0', 'ask1']);
});

const viewer = 'https://browser-viewer.novaylo.com/';

test.each([
	[viewer, viewer],
	[viewer.slice(0, -1), undefined],
	[`${viewer}session`, undefined],
	[`${viewer}?next=elsewhere`, undefined],
	[`${viewer}#session`, undefined],
	['https://browser-viewer.novaylo.com.example.org/', undefined],
	['http://browser-viewer.novaylo.com/', undefined]
])(
	'only the exact viewer address enables the Hub action after transfer (%s)',
	async (url, expected) => {
		const question = `Open ${url} now?`;
		const answer = await mac(trackerOf(1, { question })).read({ version: 1 });
		const parsed = parseLinkedOpenAsks(answer);
		expect(parsed?.asks[0]?.question).toBe(question);
		expect(browserViewerUrl(parsed?.asks[0]?.question)).toBe(expected);
	}
);

test.each([
	['private', { sensitive: true }],
	['deleted', { deleted: true }],
	['personal', { agent: 'personal' }],
	['family', { agent: 'family' }],
	['parent', { agent: 'dad' }],
	['ignored', { status: 'ignored' }],
	['already answered', { resolved: true }]
])('a question on a %s item never leaves the Mac', async (_name, change) => {
	const [hidden] = trackerOf(1, { ...change, id: 'hidden', question: 'Hidden words?' });
	const answer = await mac([...trackerOf(1), hidden]).read({ version: 1 });
	expect(answer).toMatchObject({ asks: [{ itemId: 'ask0' }], total: 1 });
	expect(JSON.stringify(answer)).not.toMatch(/hidden/i);
});

test.each([
	[99, 99],
	[100, 100],
	[101, 100]
])(
	'%i open questions show the first %i after skipping a resolved question',
	async (total, shown) => {
		const [first, ...rest] = trackerOf(total + 1);
		const items = [{ ...first, resolved: true }, ...rest];
		const parsed = parseLinkedOpenAsks(await mac(items).read({ version: 1 }));
		expect(parsed?.total).toBe(total);
		expect(parsed?.asks.map((ask) => ask.itemId)).toEqual(
			Array.from({ length: shown }, (_, index) => `ask${index + 1}`)
		);
	}
);

test('a long list is cut at 100 and still says how many there are', async () => {
	const parsed = parseLinkedOpenAsks(await mac(trackerOf(130)).read({ version: 1 }));
	expect(parsed?.asks).toHaveLength(100);
	expect(parsed?.total).toBe(130);
});

test('a Tracker that cannot be read is said so, never shown as an empty list', async () => {
	const answer = await mac(new Error('refused')).read({ version: 1 });
	expect(answer).toEqual({ version: 1, status: 'unavailable' });
	expect(parseLinkedOpenAsks(answer)).toBeNull();
});

test.each([{}, { version: 2 }, { version: 1, project: 'x' }])(
	'the Mac refuses a request it does not know: %j',
	async (input) => {
		const read = vi.fn();
		await expect(createHomeReads(read as never).homeOpenAsks(input)).rejects.toMatchObject({
			code: 'version' in input && !('project' in input) ? 'unknown-method' : 'invalid-message'
		});
		expect(read).not.toHaveBeenCalled();
	}
);

test('one unreadable question is counted and the others stay', async () => {
	const answer = await mac(trackerOf(2)).read({ version: 1 });
	answer.asks[0].options = [];
	expect(parseLinkedOpenAsks(answer)).toMatchObject({
		unreadable: 1,
		total: 2,
		asks: [{ itemId: 'ask1' }]
	});
	expect(() => parseLinkedOpenAsks({ version: 1, status: 'ready' })).toThrow();
});
