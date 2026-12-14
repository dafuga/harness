import type { Row } from '../support/linkedReadsMac.types';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { homeReadMethods } from '../../../remote/src/models/networking-security/RemoteValues';
import { trackerHiddenItems } from '../../../../src/utils/projects-sessions/trackerHiddenItems';
import { guardHidden } from '../../../reports/src/lib/projects-sessions/hub-home/hiddenGuard';
import type { TrackerSources } from '../../../reports/src/lib/projects-sessions/project-overview/projectOverviewTracker.types';
import { now, recent, tomorrow, task, question, mac, fieldsOf } from '../support/linkedReadsMac';

beforeEach(() => void vi.useFakeTimers({ now, toFake: ['Date'] }));
afterEach(() => void vi.useRealTimers());

const chatId = 'chat00abcd';
const messageId = (tail: string) => `${chatId}-0000000${tail}`;
/** Every read as the Hub receives it, with the detail of every task that is shown. */
async function everything({ ask }: ReturnType<typeof mac>) {
	const answers = homeReadMethods.map(async (method) => [
		method,
		await ask(method, fieldsOf(method))
	]);
	return Object.fromEntries(await Promise.all(answers));
}
const chat = (...texts: string[]) =>
	task(chatId, {
		title: 'Hub chat with Chief of Staff',
		agent: 'cos',
		kind: 'plan',
		notes_log: texts.map((text) => ({ at: recent, text }))
	});
const visible = [
	task('seen', { title: 'Invented work', status: 'in_progress' }),
	task('plan1', { kind: 'plan', title: 'Invented plan' }),
	task('soon', { kind: 'reminder', title: 'Invented errand', remind_at: tomorrow }),
	chat(`Hub message ${messageId('1')} to Chief of Staff: Invented hello`)
];

const hiding = [
	['sensitive', { sensitive: true }],
	['deleted', { deleted: true }],
	['ignored', { status: 'ignored' }],
	['personal', { agent: 'personal' }],
	['personal list', { agent: 'personal-home' }],
	['family', { agent: 'family' }],
	['parent', { agent: 'dad' }]
] as const;

test.each(hiding)('a %s item changes nothing in any answer', async (_name, change) => {
	const secret = { title: 'Zebra dentist', notes_log: [{ at: recent, text: 'Zebra note' }] };
	const rows: Row[] = [
		task('zebra1aaaa', { ...question, ...secret, ...change }),
		task('zebra2aaaa', { ...secret, kind: 'plan', ...change }),
		task('zebra3aaaa', { ...secret, kind: 'reminder', remind_at: tomorrow, ...change }),
		task('zebra4aaaa', { ...secret, status: 'in_progress', ...change }),
		task('zebra5aaaa', { title: 'Zebra step', parent: 'zebra2aaaa' }),
		task('zebra6aaaa', { title: 'Zebra part', parent: 'zebra5aaaa', status: 'in_progress' })
	];
	const without = await everything(mac(visible));
	const answers = await everything(mac([...visible, ...rows]));
	expect(JSON.stringify(answers)).not.toMatch(/zebra/i);
	// The same answers as if they did not exist: no count, gap or time gives one away.
	expect(answers).toEqual(without);
	for (const { id } of rows)
		expect(await mac([...visible, ...rows]).ask('homeTaskDetail', { itemId: id })).toMatchObject({
			task: null
		});
});

test.each(hiding)('no other text quotes a %s item', async (_name, change) => {
	const hidden = task('zebra1aaaa', { title: 'Reminder: Zebra dentist (asked by Kim)', ...change });
	const quotes = ['see ZEBRA – dentist first', 'waits for [zebra1]', 'after zebra1aaaa'];
	const notes = (texts: string[]) => texts.map((text) => ({ at: recent, text }));
	const rows = quotes.flatMap((text, index) => [
		task(`busy${index}`, { status: 'in_progress', notes_log: notes(['Invented step', text]) }),
		task(`stuck${index}`, { status: 'blocked', blocked_reason: text, area_claim: text }),
		task(`asked${index}`, { ...question, question: `${text}?`, agent: `team${index}` }),
		task(`plan${index}`, { kind: 'plan', status: 'blocked', blocked_reason: text })
	]);
	const talk = chat(
		`Hub message ${messageId('1')} to Chief of Staff: Invented hello`,
		...quotes.map((text, at) => `Hub message ${messageId(`${at + 2}`)} to Chief of Staff: ${text}`),
		...quotes.map((text) => `Reply to Hub message ${messageId('1')}: ${text}`),
		`Reply to Hub message ${messageId('1')}: Invented reply`
	);
	const reads = mac([hidden, ...visible.slice(0, 3), talk, ...rows]);
	const answers = await everything(reads);
	expect(answers.homeOpenAsks).toMatchObject({ asks: [], total: 0 });
	expect(JSON.stringify(answers)).not.toMatch(/zebra/i);
	expect(answers.homeChiefMessages.messages.map(({ text }: Row) => text)).toEqual([
		'Invented hello',
		'Invented reply'
	]);
	for (const { id } of rows) {
		const { task: shown } = await reads.ask('homeTaskDetail', { itemId: id });
		expect(shown.card.row.itemId).toBe(id);
		expect(JSON.stringify(shown)).not.toMatch(/zebra/i);
	}
	expect(JSON.stringify(answers.homeTasksBoard)).toContain('Invented step');
});

test('a title that names a private item is hidden, one that shares words with an ignored one is not', async () => {
	const shown = task('seen', { title: 'Book the zebra dentist visit' });
	const board = async (change: Row) =>
		JSON.stringify(
			await mac([shown, task('zebra1aaaa', { title: 'Zebra dentist', ...change })]).ask(
				'homeTasksBoard'
			)
		);
	expect(await board({ sensitive: true })).not.toMatch(/zebra/i);
	expect(await board({ status: 'ignored' })).toContain('Book the zebra dentist visit');
});

test('when hidden items cannot be told, every read says unavailable', async () => {
	const { fetcher } = mac(visible);
	const { createHomeReads } =
		await import('../../../desktop/src/lib/development-tooling/desktop-initialization/tracker-overview-publisher/createHomeReads');
	const reads = createHomeReads((async (target: string) => {
		if (String(target).endsWith('/hidden-items')) throw new Error('refused');
		return fetcher(target);
	}) as unknown as typeof fetch);
	for (const method of homeReadMethods)
		expect(await reads[method]({ version: 1, ...fieldsOf(method) })).toEqual({
			version: 1,
			status: 'unavailable'
		});
});

test('a session of a hidden item is dropped, and another one keeps no reason that quotes it', () => {
	const run = (id: number, item_id: string, failure_reason: string | null = null) => ({
		id,
		item_id,
		node: 'studio-mac',
		state: 'running',
		ended_at: null,
		failure_reason
	});
	const items = [task('seen'), task('zebra1aaaa', { title: 'Zebra dentist', agent: 'family' })];
	const runs = [run(1, 'seen', 'Waits for zebra dentist'), run(2, 'zebra1aaaa'), run(3, 'gone')];
	const all = { items, runs, machines: [] } as unknown as TrackerSources;
	const { cleanSources, cleanRuns } = guardHidden(trackerHiddenItems(items as never));
	expect(cleanSources(all, now).runs).toMatchObject([{ id: 1, failure_reason: null }]);
	expect(cleanRuns(all.runs).map((one) => one.id)).toEqual([1, 3]);
});

test('one task finished long ago still shows its notes, without those that quote a hidden item', async () => {
	const notes_log = ['Invented step', 'Asked the zebra dentist'].map((text) => ({
		at: recent,
		text
	}));
	const updated_at = new Date(now - 30 * 86_400_000).toISOString();
	const { ask } = mac([
		task('seen', { status: 'done', updated_at, notes_log }),
		task('zebra1aaaa', { title: 'Zebra dentist', sensitive: true })
	]);
	const { task: shown } = await ask('homeTaskDetail', { itemId: 'seen' });
	expect(shown.notes.map(({ text }: Row) => text)).toEqual(['Invented step']);
});

test.each(['homeTasksBoard', 'homeAgents'] as const)(
	'%s checks privacy again when reading selected details',
	async (method) => {
		const { createHomeReads } =
			await import('../../../desktop/src/lib/development-tooling/desktop-initialization/tracker-overview-publisher/createHomeReads');
		const { fetcher } = mac([
			task('changing', { status: 'in_progress', title: 'Zebra appointment' })
		]);
		const read = (hidden: unknown) =>
			createHomeReads((async (target, init) => {
				const response = await fetcher(target, init);
				if (new URL(String(target)).pathname !== '/home-details') return response;
				return Response.json({ ...((await response.json()) as Row), hidden });
			}) as typeof fetch)[method]({ version: 1 });
		expect(await read(null)).toEqual({ version: 1, status: 'unavailable' });
		const changed = await read([{ id: 'changing', title: 'Zebra appointment', secret: true }]);
		expect(changed).toEqual(await mac().ask(method));
	}
);
