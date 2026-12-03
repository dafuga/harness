import { expect, test, vi } from 'vitest';
import type { HomeOutgoingSource } from '$reports/components/projects-sessions/hub-home/hubHomeOutgoingDraft.types';
import { nativePersonalActions } from '../../../src/utils/projects-sessions/nativePersonalActions';

test('the Mac and iPhone offer no agent or chat action they cannot save', () => {
	const actions = nativePersonalActions(
		() => undefined,
		() => {}
	);
	for (const name of [
		'createAgent',
		'addTool',
		'addChannel',
		'removeChannel',
		'sendChat'
	] as const) {
		expect(actions[name]).toBeUndefined();
	}
});

test('a draft action goes to the outgoing bridge and then refreshes Home', async () => {
	const write = vi.fn(async () => ({}));
	const sync = vi.fn();
	const bridge = { read: async () => [], write } as unknown as HomeOutgoingSource;
	const actions = nativePersonalActions(() => bridge, sync);
	await actions.sendDraft('draft-1', 2);
	expect(write).toHaveBeenCalledWith({ id: 'draft-1', revision: 2, action: 'send' });
	await actions.discardDraft('draft-1', 3);
	expect(write).toHaveBeenLastCalledWith({ id: 'draft-1', revision: 3, action: 'discard' });
	expect(sync).toHaveBeenCalledTimes(2);
});
