import { expect, test } from 'vitest';
import {
	formatNativeTrackerDraft,
	nativeTrackerDraftRequest
} from '../../../src/commands/projects-sessions/tracker-command/nativeTrackerDraftRequest';
import { nativeTrackerArgs } from '../../../src/commands/projects-sessions/tracker-command/nativeTrackerRequest';

test('parses tracker draft show and discard requests and rejects invalid usage', () => {
	expect(nativeTrackerArgs(['draft', 'list']).request).toEqual({
		method: 'GET',
		path: '/outgoing-drafts'
	});
	expect(nativeTrackerArgs(['draft', 'show', '45c5ecd2']).request).toEqual({
		method: 'GET',
		path: '/outgoing-drafts/45c5ecd2'
	});
	expect(nativeTrackerArgs(['draft', 'discard', '45c5ecd2']).request).toEqual({
		method: 'POST',
		path: '/outgoing-drafts/45c5ecd2/discard'
	});
	expect(() => nativeTrackerDraftRequest(['show'])).toThrow(
		'usage: tracker draft create <json-file> | draft list | draft show <id> | draft discard <id>'
	);
	expect(() => nativeTrackerDraftRequest(['discard', '45c5ecd2', 'extra'])).toThrow(
		'usage: tracker draft create <json-file> | draft list | draft show <id> | draft discard <id>'
	);
});

test('formats draft show output with channel, target and body and discard summary', () => {
	const shown = formatNativeTrackerDraft('show', {
		id: '45c5ecd2-1111-4111-8111-111111111111',
		itemId: 'ex17j6abcd',
		conversationId: 'cos',
		by: 'daniel-primary-mbp',
		at: 1795815000000,
		revision: 1,
		status: 'draft',
		delivery: 'idle',
		updatedBy: 'daniel-primary-mbp',
		updatedAt: 1795815000000,
		receipt: null,
		message: {
			channel: 'telegram',
			account: 'daniel-tg',
			to: ['@andriy'],
			cc: [],
			body: 'VP-0005 update ready'
		}
	});
	expect(shown).toContain('channel: telegram (daniel-tg)');
	expect(shown).toContain('target: @andriy');
	expect(shown).toContain('body:\nVP-0005 update ready');
	expect(
		formatNativeTrackerDraft('discard', {
			id: '45c5ecd2-1111-4111-8111-111111111111',
			itemId: 'ex17j6abcd',
			channel: 'telegram',
			status: 'discarded',
			delivery: 'idle',
			revision: 1
		})
	).toBe(
		'discarded draft 45c5ecd2-1111-4111-8111-111111111111 (telegram, item ex17j6abcd, revision 1)'
	);
});
