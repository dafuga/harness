import { describe, expect, test } from 'vitest';
import type {
	HomeOutgoingDraft,
	HomeOutgoingFields
} from '../../src/components/projects-sessions/hub-home/hubHomeOutgoingDraft.types';
import {
	commitSend,
	deriveSendCardState,
	undoChanges
} from '../../src/components/projects-sessions/hub-home/hubSendCardState';
import type { SendCardLocalState } from '../../src/components/projects-sessions/hub-home/hubSendCardState.types';

const agentDraft = 'Bring the old chess clock.';

function draftOf(overrides: Partial<HomeOutgoingDraft> = {}): HomeOutgoingDraft {
	return {
		id: 'draft-1',
		revision: 3,
		status: 'draft',
		delivery: 'idle',
		message: {
			channel: 'imessage',
			account: 'your iMessage',
			to: ['Dad'],
			cc: [],
			body: agentDraft
		},
		...overrides
	};
}

function localOf(overrides: Partial<SendCardLocalState> = {}): SendCardLocalState {
	return { originalBody: agentDraft, focused: false, ...overrides };
}

describe('Send card transitions', () => {
	test('draft -> editing -> edited -> undo returns to the agent draft', async () => {
		const draft = draftOf();
		const local = localOf();
		expect(deriveSendCardState(draft, local).phase).toBe('draft');
		expect(deriveSendCardState(draft, local).hint).toBe('Tap the text to change it');

		local.focused = true;
		expect(deriveSendCardState(draft, local).phase).toBe('editing');

		local.text = 'Bring the chess clock and the bag.';
		const typing = deriveSendCardState(draft, local);
		expect(typing.hasChanges).toBe(true);
		expect(typing.canUndo).toBe(true);
		expect(typing.hint).toBe('Send uses exactly this text');

		local.focused = false;
		const blurred = deriveSendCardState(draft, local);
		expect(blurred.phase).toBe('edited');
		expect(blurred.chipLabel).toBe('Edited by you');
		expect(blurred.hint).toBe('Your version will be sent');
		expect(blurred.body).toBe('Bring the chess clock and the bag.');

		await undoChanges(draft, local, async () => undefined);
		const undone = deriveSendCardState(draft, local);
		expect(undone.phase).toBe('draft');
		expect(undone.body).toBe(agentDraft);
		expect(undone.canUndo).toBe(false);
	});

	test('a saved edit is compared with the agent draft and Undo saves the original back', async () => {
		const saved = draftOf({
			message: { ...draftOf().message, body: 'Edited by Daniel' }
		});
		const local = localOf();
		const view = deriveSendCardState(saved, local);
		expect(view.editedByUser).toBe(true);
		expect(view.hasChanges).toBe(true);
		expect(view.originalBody).toBe(agentDraft);

		const saves: { fields: HomeOutgoingFields; revision: number }[] = [];
		await undoChanges(saved, local, async (version, fields) => {
			saves.push({ fields, revision: version.revision });
		});
		expect(saves).toEqual([
			{ revision: 3, fields: { to: ['Dad'], cc: [], subject: undefined, body: agentDraft } }
		]);
		expect(deriveSendCardState(saved, local).phase).toBe('draft');
	});
});

describe('Send card double-send lock', () => {
	test('sendingRevision equal to the draft revision disables every control', () => {
		const draft = draftOf();
		const view = deriveSendCardState(draft, localOf({ sendingRevision: draft.revision }));
		expect(view.phase).toBe('sending');
		expect(view.controlsDisabled).toBe(true);
		expect(view.canSend).toBe(false);
		expect(view.canEdit).toBe(false);
		expect(view.canDiscard).toBe(false);
		expect(view.primaryLabel).toBe('Sending…');
	});

	test('a second tap while a send is pending does not send again', async () => {
		const draft = draftOf();
		const local = localOf();
		const calls: string[] = [];
		let release: () => void = () => undefined;
		const send = () =>
			new Promise<void>((resolve) => {
				calls.push('send');
				release = resolve;
			});
		const first = commitSend(draft, local, { send });
		const second = await commitSend(draft, local, { send });
		expect(second).toBe('ignored');
		release();
		expect(await first).toBe('requested');
		expect(calls).toEqual(['send']);
		expect(local.sendingRevision).toBeUndefined();
	});
});

describe('Send card save and failure', () => {
	test('edits are saved and sent with the same revision', async () => {
		const draft = draftOf();
		const local = localOf({ focused: false, text: 'Bring the chess clock, please.' });
		const versions: { step: string; revision: number }[] = [];
		const result = await commitSend(draft, local, {
			edit: async (version) => {
				versions.push({ step: 'edit', revision: version.revision });
			},
			send: async (version) => {
				versions.push({ step: 'send', revision: version.revision });
			}
		});
		expect(result).toBe('requested');
		expect(versions).toEqual([
			{ step: 'edit', revision: 3 },
			{ step: 'send', revision: 3 }
		]);
	});

	test('a thrown send is unconfirmed and cannot be retried', async () => {
		const draft = draftOf();
		const local = localOf();
		const result = await commitSend(draft, local, {
			send: async () => {
				throw new Error('network');
			}
		});
		expect(result).toBe('unconfirmed');
		const view = deriveSendCardState(draft, local);
		expect(view.phase).toBe('unconfirmed');
		expect(view.canRetry).toBe(false);
	});
});

describe('Send card receipt labels', () => {
	test('sent shows the time and the edited marker', () => {
		const sentAt = new Date('2026-11-30T18:42:00').getTime();
		const view = deriveSendCardState(
			draftOf({
				status: 'sent',
				message: { ...draftOf().message, body: 'Edited text' }
			}),
			localOf({ settledAt: sentAt })
		);
		expect(view.phase).toBe('sent');
		expect(view.receiptLabel).toMatch(/^Sent \d{2}:\d{2} · edited by you$/);
		expect(view.controlsDisabled).toBe(true);
	});

	test('discarded shows nothing was sent', () => {
		const view = deriveSendCardState(draftOf({ status: 'discarded' }), localOf());
		expect(view.phase).toBe('discarded');
		expect(view.receiptLabel).toMatch(/^Discarded( \d{2}:\d{2})? · nothing was sent$/);
		expect(view.canSend).toBe(false);
	});

	test('confirmed failure offers Try again with the reason', () => {
		const view = deriveSendCardState(
			draftOf({ delivery: 'failed', reason: 'your Mac was offline' }),
			localOf()
		);
		expect(view.phase).toBe('failed');
		expect(view.primaryLabel).toBe('Try again');
		expect(view.canRetry).toBe(true);
		expect(view.canSend).toBe(true);
		expect(view.notice).toBe('Not sent: your Mac was offline. Nothing was delivered.');
	});

	test('unconfirmed delivery offers no retry', () => {
		const view = deriveSendCardState(draftOf({ delivery: 'unconfirmed' }), localOf());
		expect(view.phase).toBe('unconfirmed');
		expect(view.canRetry).toBe(false);
		expect(view.canSend).toBe(false);
		expect(view.canDiscard).toBe(true);
	});
});
