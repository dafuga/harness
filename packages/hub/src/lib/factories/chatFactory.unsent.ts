import { rememberOnDevice } from '@dafuga01/factory-runtime/modules/rememberOnDevice';
import type { DeviceStore } from '@dafuga01/factory-runtime/modules/rememberOnDevice.types';
import type { ChatDraft, ChatScope } from './chatFactory.types';

const device = rememberOnDevice({ format: 'json' });
const key = (scope: ChatScope) =>
	'harness.hub.unsentMessage.' +
	[scope.accountId, scope.instanceId, scope.target, scope.agentId, scope.itemId]
		.map(encodeURIComponent)
		.join('/');

/** Keeps a message on this device until the server accepts it. Never for Vault or secret input. */
export function keepUnsentMessage(draft: ChatDraft, open: () => DeviceStore | null): boolean {
	if (!draft.scope.accountId.trim()) return false;
	const { id, text, state } = draft;
	return device.write(open, key(draft.scope), state === 'accepted' ? null : { id, text, state });
}

/** Forgets the kept message; call it when `ChatFactory.receive` returns null. */
export function clearUnsentMessage(scope: ChatScope, open: () => DeviceStore | null): boolean {
	return Boolean(scope.accountId.trim()) && device.write(open, key(scope), null);
}

/**
 * The kept message with its first id. Only one still being written is editable: any other may
 * have arrived, so it comes back as failed and can only be sent again unchanged.
 */
export function readUnsentMessage(
	scope: ChatScope,
	open: () => DeviceStore | null
): ChatDraft | null {
	if (!scope.accountId.trim()) return null;
	const kept = device.read(open, key(scope)) as Partial<ChatDraft> | null;
	if (typeof kept?.id !== 'string' || typeof kept.text !== 'string' || !kept.text) return null;
	const state = kept.state === 'editing' ? 'editing' : 'failed';
	return { scope, id: kept.id, text: kept.text, state };
}

/** Only an editing message belongs in the composer. Never replace a pending delivery. */
export function openMessageEditor(
	accountId: string,
	agent: { id: string; itemId: string | null; runId?: string | null },
	open: () => DeviceStore | null
) {
	const instanceId = agent.id === 'cos' ? 'cos' : agent.runId;
	const itemId = agent.id === 'cos' ? 'cos' : agent.itemId;
	if (!accountId.trim() || !itemId || !instanceId) return null;
	const scope: ChatScope = { accountId, instanceId, itemId, agentId: agent.id, target: 'agent' };
	const saved = readUnsentMessage(scope, open);
	if (saved && saved.state !== 'editing') return null;
	let previous = saved?.text ?? '';
	let id = saved?.id;
	return {
		text: previous,
		edit(text: string) {
			const current = readUnsentMessage(scope, open);
			if (
				current &&
				(current.state !== 'editing' || current.id !== id || current.text !== previous)
			)
				return;
			if (!text) {
				if (current) clearUnsentMessage(scope, open);
				id = undefined;
			} else {
				id ??= crypto.randomUUID();
				keepUnsentMessage({ scope, id, text, state: 'editing' }, open);
			}
			previous = text;
		}
	};
}
