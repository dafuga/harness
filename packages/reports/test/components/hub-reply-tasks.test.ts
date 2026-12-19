import { render } from 'svelte/server';
import { describe, expect, test, vi } from 'vitest';
import HubReplyDetail from '../../src/components/projects-sessions/hub-home/HubReplyDetail.svelte';
import HubReplyListCard from '../../src/components/projects-sessions/hub-home/HubReplyListCard.svelte';
import type { HomeOutgoingDraft } from '../../src/components/projects-sessions/hub-home/hubHomeOutgoingDraft.types';
import {
	openReplyChat,
	pairReplyTasks,
	replyAreaTag,
	replyListSummary,
	replyTaskColumn,
	scopedReplyPairs
} from '../../src/components/projects-sessions/hub-home/hubReplyTasks';
import type { HubReplyTask } from '../../src/components/projects-sessions/hub-home/hubReplyTasks.types';
const body = 'The 9th works for us. I’ll book the train tonight, arriving Friday';

const task = (overrides: Partial<HubReplyTask> = {}): HubReplyTask => ({
	id: 'camille',
	title: 'Reply to Camille about the January visit',
	area: 'personal',
	agent: { id: 'family', label: 'Family' },
	received: {
		from: 'Camille',
		channel: 'iMessage',
		at: 'Fri 27 Nov, 19:12',
		text: 'Which weekend in January works for you two? We are free the 9th or the 16th.'
	},
	history: [
		{ at: '18:36', text: 'Family drafted the reply' },
		{ at: '18:40', text: 'You started editing the text' }
	],
	...overrides
});

const draft = (overrides: Partial<HomeOutgoingDraft> = {}): HomeOutgoingDraft => ({
	id: 'camille',
	revision: 2,
	status: 'draft',
	delivery: 'idle',
	canSend: true,
	message: {
		channel: 'imessage',
		account: 'Your iMessage',
		to: ['Camille'],
		cc: [],
		body
	},
	...overrides
});

const noop = () => {};
const asyncNoop = async () => {};

const listCard = (
	t: HubReplyTask,
	d: HomeOutgoingDraft,
	scope: 'work' | 'personal' | 'both' = 'personal'
) =>
	render(HubReplyListCard, {
		props: { task: t, draft: d, scope, open: noop, send: asyncNoop }
	}).body;

const detail = (t: HubReplyTask, d: HomeOutgoingDraft) =>
	render(HubReplyDetail, {
		props: {
			task: t,
			draft: d,
			scope: 'personal',
			onEdit: asyncNoop,
			onSend: asyncNoop,
			onDiscard: asyncNoop,
			onOpenChat: noop,
			onClose: noop
		}
	}).body;

describe('list card summary: Send appears only when the whole draft fits in three lines', () => {
	test('short-reply-fits-three-lines-and-offers-send-and-open', () => {
		const summary = replyListSummary(task(), draft());
		expect(summary.fitsInListCard).toBe(true);
		expect(summary.showQuickSend).toBe(true);
		expect(summary.preview).toBe(body);
		expect(summary.preview.endsWith('…')).toBe(false);
		expect(summary.chip).toBe('Reply ready');
	});

	test('long-reply-truncates-to-three-lines-and-shows-open-only', () => {
		const longLines = ['one', 'two', 'three', 'four', 'five'].join('\n');
		const fiveLines = replyListSummary(
			task(),
			draft({ message: { ...draft().message, body: longLines } })
		);
		expect(fiveLines.fitsInListCard).toBe(false);
		expect(fiveLines.showQuickSend).toBe(false);
		expect(fiveLines.preview.endsWith('…')).toBe(true);

		const longChars = 'x'.repeat(240);
		const oneLong = replyListSummary(
			task(),
			draft({ message: { ...draft().message, body: longChars } })
		);
		expect(oneLong.fitsInListCard).toBe(false);
		expect(oneLong.showQuickSend).toBe(false);
		expect(oneLong.preview.endsWith('…')).toBe(true);
		expect(oneLong.preview.length).toBeLessThanOrEqual(180);
	});

	test('a sent or discarded draft never offers a quick Send', () => {
		expect(replyListSummary(task(), draft({ status: 'sent', receipt: {} })).showQuickSend).toBe(
			false
		);
		expect(replyListSummary(task(), draft({ status: 'discarded' })).showQuickSend).toBe(false);
	});

	test('a draft that cannot be sent shows Your move and no quick Send', () => {
		const summary = replyListSummary(task(), draft({ canSend: false }));
		expect(summary.showQuickSend).toBe(false);
		expect(summary.chip).toBe('Your move');
	});
});

describe('replyTaskColumn: sent and discarded tasks leave Needs you for Done', () => {
	test('sent-or-discarded-reply-leaves-needs-you-for-done', () => {
		const sent = replyTaskColumn(task(), draft({ status: 'sent', receipt: {} }));
		expect(sent.column).toBe('done');
		expect(sent.label.startsWith('Sent')).toBe(true);

		const discarded = replyTaskColumn(task(), draft({ status: 'discarded' }));
		expect(discarded.column).toBe('done');
		expect(discarded.label).toBe('Discarded');

		const open = replyTaskColumn(task(), draft({ status: 'draft' }));
		expect(open.column).toBe('needs');
		expect(open.label).toBe('Reply ready');
	});
});

describe('scoped board helpers', () => {
	const work = task({ id: 'atlas', area: 'work', title: 'Reply to Delta' });
	const personal = task();
	const drafts = [draft({ id: 'atlas' }), draft({ id: 'camille' }), draft({ id: 'orphan' })];

	test('pairs tasks with their drafts and drops a task that has no draft', () => {
		const pairs = pairReplyTasks([work, personal], drafts);
		expect(pairs.map((pair) => pair.task.id)).toEqual(['atlas', 'camille']);
	});

	test('filters by area and keeps every area in Both', () => {
		const pairs = pairReplyTasks([work, personal], drafts);
		expect(scopedReplyPairs(pairs, 'work').map((p) => p.task.id)).toEqual(['atlas']);
		expect(scopedReplyPairs(pairs, 'personal').map((p) => p.task.id)).toEqual(['camille']);
		expect(scopedReplyPairs(pairs, 'both')).toHaveLength(2);
	});

	test('shows the area tag only in Both', () => {
		expect(replyAreaTag(work, 'both')).toBe('Work');
		expect(replyAreaTag(work, 'work')).toBeUndefined();
		expect(replyAreaTag(personal, 'personal')).toBeUndefined();
	});
});

describe('openReplyChat: the conversation link passes the agent id', () => {
	test('opens-agent-chat-on-link-click', () => {
		const onOpenChat = vi.fn();
		openReplyChat(task(), onOpenChat);
		expect(onOpenChat).toHaveBeenCalledWith('family');
		expect(onOpenChat).toHaveBeenCalledTimes(1);
	});
});

describe('HubReplyListCard markup', () => {
	test('shows title, chip, preview and Open, with Send only when it fits', () => {
		const html = listCard(task(), draft());
		expect(html).toContain('Reply to Camille about the January visit');
		expect(html).toContain('Reply ready');
		expect(html).toContain('>Open<');
		expect(html).toContain('>Send<');
		expect(html).not.toContain('<textarea');
		expect(html).not.toContain('<input');
	});

	test('hides Send on a long reply and tags the area only in Both', () => {
		const longDraft = draft({ message: { ...draft().message, body: 'x'.repeat(240) } });
		expect(listCard(task(), longDraft)).not.toContain('>Send<');
		expect(listCard(task(), draft(), 'both')).toContain('Personal');
		expect(listCard(task(), draft(), 'personal')).not.toContain('reply-area');
	});
});

describe('HubReplyDetail markup', () => {
	test('renders-received-message-chat-link-send-card-and-history', () => {
		const html = detail(task(), draft());
		expect(html).toContain('Reply ready');
		expect(html).toContain('Which weekend in January works for you two?');
		expect(html).toContain('Camille wrote');
		expect(html).toContain('Open the conversation in the Family chat');
		expect(html).toContain('Your reply');
		expect(html).toContain('Send uses exactly this text');
		expect(html).toContain('Nothing is sent until you tap Send.');
		expect(html).toContain('>Edit<');
		expect(html).toContain('>Send<');
		expect(html).toContain('History');
		expect(html).toContain('Family drafted the reply');
		expect(html).toContain('You started editing the text');
	});

	test('renders-sent-done-state-after-send', () => {
		const html = detail(task({ editedByUser: true }), draft({ status: 'sent', receipt: {} }));
		expect(html).toContain('Done');
		expect(html).toContain('Sent exactly as shown. The item moved to Done.');
		expect(html).toContain('edited by you');
		expect(html).not.toContain('>Send<');
		expect(html).not.toContain('>Discard<');
	});

	test('a discarded reply shows the Discarded state with no Send card actions', () => {
		const html = detail(task(), draft({ status: 'discarded' }));
		expect(html).toContain('Discarded. The item moved to Done.');
		expect(html).not.toContain('Undo changes');
	});
});

test('a missing receipt never completes a reply or permits a duplicate send', () => {
	const missing = draft({ status: 'sent' });
	expect(replyTaskColumn(task(), missing).column).toBe('needs');
	expect(detail(task(), missing)).not.toContain('Sent exactly');
	for (const delivery of ['sending', 'unconfirmed'] as const) {
		const pending = draft({ delivery });
		expect(listCard(task(), pending)).not.toContain('>Send<');
		expect(detail(task(), pending)).not.toContain('Sent exactly');
	}
});
