import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createHomeChatWriter } from '../../../desktop/src/lib/development-tooling/desktop-initialization/tracker-overview-publisher/createHomeChatWriter';
import { createHomeReads } from '../../../desktop/src/lib/development-tooling/desktop-initialization/tracker-overview-publisher/createHomeReads';
import { homeReadMethods } from '../../../remote/src/models/networking-security/RemoteValues';
import { liveTracker, options } from '../support/liveTracker';
import type { TrackerFields } from '../support/liveTracker.types';

const now = Date.UTC(2026, 10, 25, 12);
beforeEach(() => void vi.useFakeTimers({ now, toFake: ['Date'] }));
afterEach(() => void vi.useRealTimers());

/** A real Tracker database with invented items; `ask` flags one with a question. */
function tracker() {
	const live = liveTracker();
	const add = (itemId: string, fields: TrackerFields) =>
		live.store.appendLocal({ itemId, fields: { agent: 'harness', status: 'open', ...fields } });
	const ask = async (itemId: string, question: string, choices: object[] = options) =>
		expect((await live.post(`/items/${itemId}/flag`, { question, options: choices })).status).toBe(
			200
		);
	const read = async () =>
		JSON.parse(JSON.stringify(await createHomeReads(live.fetcher).homeOpenAsks({ version: 1 })));
	return { ...live, add, ask, read };
}

const hiding: [string, TrackerFields][] = [
	['sensitive', { sensitive: 1 }],
	['deleted', { deleted: 1 }],
	['ignored', { status: 'ignored' }],
	['personal', { agent: 'personal' }],
	['family', { agent: 'family' }],
	['parent', { agent: 'dad' }]
];

test.each(hiding)('no open question comes from or names a %s item', async (_name, change) => {
	const live = tracker();
	live.add('shown1', { title: 'Invented release' });
	await live.ask('shown1', 'Ship the invented release?');
	const without = await live.read();

	live.add('zebra1aaaa', { title: 'Zebra dentist', kind: 'plan' });
	live.add('step1', { title: 'Book a visit', parent: 'zebra1aaaa' });
	live.add('step2', { title: 'Confirm the visit', parent: 'step1' });
	for (const id of ['step1', 'step2']) await live.ask(id, 'Is Tuesday fine?');
	for (const id of ['named1', 'named2', 'named3', 'named4']) live.add(id, { title: `Work ${id}` });
	await live.ask('named1', 'Do this before the zebra dentist?');
	await live.ask('named2', 'Which one first?', [
		{ label: 'Zebra dentist', effect: 'Does that first.', recommended: true },
		options[1]
	]);
	await live.ask('named3', 'Which one first?', [
		{ label: 'This', effect: 'Moves Zebra Dentist to May.', recommended: true },
		options[1]
	]);
	await live.ask('named4', 'Does this wait for zebra1aaaa?');

	expect((await live.read()).total).toBe(7);
	live.add('zebra1aaaa', change);

	// The same answer as if none of it existed: no count, gap or time gives one away.
	expect(await live.read()).toEqual(without);
	expect(without).toMatchObject({ total: 1, asks: [{ itemId: 'shown1' }] });
	live.close();
});

test.each(hiding)('no read of a real Tracker names a %s item', async (_name, change) => {
	const live = tracker();
	const note = async (id: string, text: string) =>
		expect((await live.post(`/items/${id}/progress`, { text })).status).toBe(200);
	live.add('zebra1aaaa', { title: 'Zebra dentist', kind: 'plan' });
	live.add('chat1', { title: 'Hub chat with Chief of Staff', agent: 'cos', kind: 'plan' });
	live.add('plan1', { title: 'Invented plan', kind: 'plan' });
	live.add('work1', { title: 'Invented work' });
	live.add('stuck1', { title: 'Invented wait', status: 'blocked', blocked_reason: 'See zebra1' });
	live.add('soon1', {
		title: 'Zebra errand',
		parent: 'zebra1aaaa',
		remind_at: '2026-11-26T09:00:00Z'
	});
	for (const text of ['Invented step', 'Asked the Zebra dentist', 'After zebra1aaaa']) {
		await note('work1', text);
		await note('plan1', text);
		await note('chat1', `Hub message: ${text}`);
	}
	const everything = async () => {
		const reads = createHomeReads(live.fetcher, undefined, async () => []);
		const answers = homeReadMethods.map((method) =>
			reads[method]({ version: 1, ...(method === 'homeTaskDetail' && { itemId: 'work1' }) })
		);
		return JSON.stringify(await Promise.all(answers));
	};
	expect(await everything()).toMatch(/zebra/i);
	live.add('zebra1aaaa', change);
	const text = await everything();
	expect(text).not.toMatch(/zebra/i);
	expect(text).not.toContain('unavailable');
	for (const shown of ['Invented plan', 'Invented work', 'Invented wait', 'Invented step'])
		expect(text).toContain(shown);
	live.close();
});

test('an answer that does not know a hidden question gets the reply for an unknown item', async () => {
	const live = tracker();
	live.add('zebra1aaaa', { title: 'Zebra dentist', sensitive: 1 });
	live.add('step1', { title: 'Book a visit', parent: 'zebra1aaaa' });
	for (const id of ['zebra1aaaa', 'step1']) await live.ask(id, 'Is Tuesday fine?');
	const send = createHomeChatWriter(live.fetcher);
	const id = '7b0f3f0e-6f0a-4c67-9d52-0d4f9f6a3c11';
	const answers = ['zebra1aaaa', 'step1', 'unknown1'].map((itemId) =>
		send(
			{
				id,
				agentId: 'harness',
				itemId,
				kind: 'answer',
				question: 'Guess?',
				text: 'Ship it',
				option: 1
			},
			'web'
		)
	);
	for (const answer of await Promise.all(answers))
		expect(answer).toEqual({ id, status: 'refused' });
	live.close();
});
