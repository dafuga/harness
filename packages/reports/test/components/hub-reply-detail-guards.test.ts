import { render } from 'svelte/server';
import { describe, expect, test } from 'vitest';
import HubReplyDetail from '../../src/components/projects-sessions/hub-home/HubReplyDetail.svelte';
import type { HomeOutgoingDraft } from '../../src/components/projects-sessions/hub-home/hubHomeOutgoingDraft.types';
import type { HubReplyTask } from '../../src/components/projects-sessions/hub-home/hubReplyTasks.types';

const task: HubReplyTask = {
	id: 'camille',
	title: 'Reply to Camille about the January visit',
	area: 'personal',
	agent: { id: 'family', label: 'Family' },
	received: {
		from: 'Camille',
		channel: 'iMessage',
		at: 'Fri 27 Nov, 19:12',
		text: 'Which weekend in January works for you two?'
	},
	history: [{ at: '18:36', text: 'Family drafted the reply' }]
};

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
		body: 'The 9th works for us.'
	},
	...overrides
});

const noop = () => {};
const asyncNoop = async () => {};

const detail = (overrides: Partial<HomeOutgoingDraft>) =>
	render(HubReplyDetail, {
		props: {
			task,
			draft: draft(overrides),
			scope: 'personal',
			onEdit: asyncNoop,
			onSend: asyncNoop,
			onDiscard: asyncNoop,
			onOpenChat: noop,
			onClose: noop
		}
	}).body;

describe('HubReplyDetail delivery guards', () => {
	test('a sending reply disables editing, send and discard without claiming Done', () => {
		const html = detail({ delivery: 'sending' });
		expect(html).toContain('Sending');
		expect(html).not.toContain('Sent exactly as shown.');
		expect(html).not.toContain('Undo changes');
		expect(html).toMatch(/<textarea[^>]*disabled/);
		expect(html).toMatch(/<button[^>]*disabled[^>]*>Discard</);
		expect(html).toMatch(/<button[^>]*disabled[^>]*>Sending…?</);
	});

	test('an unconfirmed reply blocks resend and editing while allowing discard', () => {
		const html = detail({ delivery: 'unconfirmed' });
		expect(html).toContain('Your move');
		expect(html).toContain('Delivery unconfirmed');
		expect(html).toContain(
			'Delivery is unconfirmed, so this card will not send it again. Check the sending service.'
		);
		expect(html).not.toContain('Sent exactly as shown.');
		expect(html).not.toContain('Undo changes');
		expect(html).toMatch(/<textarea[^>]*disabled/);
		expect(html).toMatch(/<button[^>]*disabled[^>]*>Send</);
		expect(html).toMatch(/<button(?![^>]*disabled)[^>]*>Discard</);
	});

	test('an unavailable sending account disables Send with an explicit notice', () => {
		const html = detail({ canSend: false });
		expect(html).toContain('Your move');
		expect(html).toContain('This sending account is unavailable.');
		expect(html).toMatch(/<button[^>]*disabled[^>]*>Send</);
		expect(html).toMatch(/<button(?![^>]*disabled)[^>]*>Discard</);
	});

	test('a failed reply remains editable and retries only when sending is allowed', () => {
		const retryable = detail({ delivery: 'failed', reason: 'offline' });
		expect(retryable).toContain('Your move');
		expect(retryable).toContain('Not sent: offline. Nothing was delivered.');
		expect(retryable).not.toMatch(/<textarea[^>]*disabled/);
		expect(retryable).toMatch(/<button(?![^>]*disabled)[^>]*>Try again</);

		const blocked = detail({ delivery: 'failed', reason: 'offline', canSend: false });
		expect(blocked).toContain('Not sent: offline. Nothing was delivered.');
		expect(blocked).toMatch(/<button[^>]*disabled[^>]*>Try again</);
	});
});
