import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import {
	formatHubMessageNote,
	formatHubReplyNote
} from '../../../../src/utils/projects-sessions/hubSessionMessages';
import * as payload from '../../src/routes/api/hub-home/linkedReadPayload';
import { now, recent, task, question, mac, detail } from '../support/linkedReadsMac';

beforeEach(() => void vi.useFakeTimers({ now, toFake: ['Date'] }));
afterEach(() => void vi.useRealTimers());

test('a task is read with its newest notes and its open question', async () => {
	const notes = Array.from({ length: 25 }, (_, index) => ({
		at: new Date(now - (30 - index) * 60_000).toISOString(),
		text: `Invented note ${index}`
	}));
	const automated = { at: recent, text: 'watchdog: nothing new' };
	const { ask } = mac([
		task('seen', { ...question, notes_log: [...notes, automated] }),
		task('other')
	]);
	const read = payload.parseTaskDetail(await ask('homeTaskDetail', detail));
	expect(read?.task).toMatchObject({
		card: { column: 'needs-you', row: { itemId: 'seen', title: 'Invented seen' } },
		ask: { itemId: 'seen', question: 'Invented question?' }
	});
	expect(read?.task?.notes).toHaveLength(20);
	expect(read?.task?.notes[0].text).toBe('Invented note 24');
	expect(
		payload.parseTaskDetail(await ask('homeTaskDetail', { itemId: 'nothere' }))?.task
	).toBeNull();
	const plain = payload.parseTaskDetail(await ask('homeTaskDetail', { itemId: 'other' }));
	expect(plain?.task).toMatchObject({ ask: null, notes: [] });
});

test('task detail keeps newest-first human notes across 19, 20 and 21 without automated displacement', async () => {
	const automatedTexts = [
		'watchdog: nothing new',
		'auto-launch requested',
		'launch started',
		'due scheduler: ticked'
	];
	for (const count of [19, 20, 21]) {
		const notesLog: { at: string; text: string }[] = [];
		const humanNotes: { at: string; text: string }[] = [];
		const totalEntries = count * 2 + 1;
		let step = 0;
		const nextAt = () => new Date(now - (totalEntries - step++) * 60_000).toISOString();
		notesLog.push({ at: nextAt(), text: automatedTexts[0] });
		for (let index = 0; index < count; index++) {
			const entry = { at: nextAt(), text: `Human note ${index}` };
			humanNotes.push(entry);
			notesLog.push(entry);
			notesLog.push({
				at: nextAt(),
				text: `${automatedTexts[(index + 1) % automatedTexts.length]} #${index}`
			});
		}
		const { ask } = mac([task('seen', { ...question, notes_log: notesLog }), task('other')]);
		const read = payload.parseTaskDetail(await ask('homeTaskDetail', detail));
		const expected = humanNotes.slice(-20).reverse();
		expect(read?.task).toMatchObject({
			card: { column: 'needs-you', row: { itemId: 'seen', title: 'Invented seen' } },
			ask: { itemId: 'seen', question: 'Invented question?' }
		});
		expect(read?.task?.notes).toHaveLength(Math.min(count, 20));
		expect(read?.task?.notes).toEqual(expected);
	}
});

test('the Chief of Staff chat holds messages with their replies, not progress notes', async () => {
	const id = 'chatcos234-1a2b3c4d';
	const chat = task('chatcos234', {
		title: 'Hub chat with Chief of Staff',
		agent: 'cos',
		kind: 'plan',
		notes_log: [
			{
				at: '2026-11-26T11:00:00.000Z',
				text: formatHubMessageNote(id, { kind: 'cos' }, 'Ship it')
			},
			{ at: '2026-11-26T11:01:00.000Z', text: formatHubReplyNote(id, 'Shipping now.') },
			{ at: '2026-11-26T11:02:00.000Z', text: 'An ordinary progress note' }
		]
	});
	const read = payload.parseChiefMessages(await mac([chat]).ask('homeChiefMessages'));
	expect(read?.unreadable).toBe(0);
	expect(read?.messages).toMatchObject([
		{ from: 'you', text: 'Ship it', messageId: id },
		{ from: 'agent', text: 'Shipping now.', replyTo: id }
	]);
	const empty = payload.parseChiefMessages(await mac([task('seen')]).ask('homeChiefMessages'));
	expect(empty?.messages).toEqual([]);
	expect(payload.parsePlans(await mac([chat]).ask('homePlans'))).toMatchObject({
		plans: [],
		total: 0
	});
});

test('agents say who needs an answer, and Chief of Staff has its name', async () => {
	const { ask } = mac([
		task('seen', question),
		task('chief', { agent: 'cos', status: 'in_progress' }),
		task('loose', {
			agent: 'other',
			status: 'blocked',
			needs_daniel: true,
			question: 'No choices?'
		})
	]);
	const read = payload.parseAgents(await ask('homeAgents'));
	expect(read).toMatchObject({ total: 3, unreadable: 0 });
	const states = Object.fromEntries(read?.agents.map(({ name, state }) => [name, state]) ?? []);
	expect(states).toMatchObject({ harness: 'needs-you', 'Chief of Staff': 'idle' });
	expect(states.other).not.toBe('needs-you');
	const recorded = payload.parseAgents(await mac([], true).ask('homeAgents'));
	expect(recorded?.unreadable).toBe(0);
	expect(recorded?.agents.some((agent) => agent.state === 'working')).toBe(true);
});

test('plans come with their steps and counts, without their documents', async () => {
	const plans = Array.from({ length: 70 }, (_, index) => task(`plan${index}`, { kind: 'plan' }));
	plans[0] = task('plan0', {
		kind: 'plan',
		updated_at: new Date(now).toISOString(),
		stage: 'design',
		planning: { stage: 'design', artifacts: {}, approvals: {} }
	});
	const steps = [
		task('step1', { parent: 'plan0', status: 'done' }),
		task('step2', { parent: 'plan0' })
	];
	const answer = await mac([...plans, ...steps]).ask('homePlans');
	const read = payload.parsePlans(answer);
	expect(read).toMatchObject({ total: 70, unreadable: 0 });
	expect(read?.plans).toHaveLength(65);
	expect(read?.plans[0]).toMatchObject({ id: 'plan0', stage: 'design', total: 2, done: 1 });
	expect(answer.plans.some((plan: object) => 'planning' in plan)).toBe(false);
});
