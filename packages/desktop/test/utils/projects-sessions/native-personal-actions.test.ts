import { expect, test, vi } from 'vitest';
import { nativePersonalActions } from '../../../src/utils/projects-sessions/nativePersonalActions';

const fields = { to: ['a@example.test'], cc: ['b@example.test'], subject: 'Review' };
const draft = {
	id: 'one',
	revision: 3,
	status: 'draft',
	delivery: 'idle',
	message: { ...fields, channel: 'gmail', account: 'owner', body: 'old' }
} as const;

test('missing native providers reject instead of acknowledging writes', async () => {
	const actions = nativePersonalActions(() => undefined, vi.fn());
	await expect(actions.sendDraft('one', 3)).rejects.toThrow();
	await expect(actions.discardDraft('one', 3)).rejects.toThrow();
	await expect(actions.editDraft('one', 3, 'new')).rejects.toThrow();
	await expect(actions.sendChat('dad', 'hello')).rejects.toThrow();
});

test('native edits preserve only writable fields from the reviewed version', async () => {
	const write = vi.fn().mockResolvedValue({
		...draft,
		revision: 4,
		message: { ...draft.message, body: 'new' }
	});
	const sync = vi.fn();
	const actions = nativePersonalActions(() => ({ read: async () => [draft], write }), sync);
	await actions.editDraft('one', 3, 'new');
	expect(write).toHaveBeenCalledWith({
		id: 'one',
		revision: 3,
		action: 'edit',
		message: { ...fields, body: 'new' }
	});
	await expect(actions.editDraft('one', 2, 'stale')).rejects.toThrow();
	expect(write).toHaveBeenCalledTimes(1);
	expect(sync).toHaveBeenCalledTimes(1);
});

test('native delivery requires matching confirmation before sync', async () => {
	const sent = { ...draft, revision: 4, status: 'sent', receipt: {} };
	const write = vi.fn();
	const sync = vi.fn();
	const actions = nativePersonalActions(() => ({ read: async () => [draft], write }), sync);
	for (const result of [undefined, draft, { ...sent, id: 'other' }, { ...sent, receipt: null }]) {
		write.mockResolvedValueOnce(result);
		await expect(actions.sendDraft('one', 3)).rejects.toThrow();
	}
	write.mockResolvedValueOnce(draft);
	await expect(actions.discardDraft('one', 3)).rejects.toThrow();
	expect(sync).not.toHaveBeenCalled();
	write.mockResolvedValueOnce(sent);
	await actions.sendDraft('one', 3);
	expect(sync).toHaveBeenCalledTimes(1);
});
