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
	const kept = draft.state === 'accepted' ? null : { id: draft.id, text: draft.text };
	return device.write(open, key(draft.scope), kept);
}

/** The kept message as an editable draft with its first id, so a resend is not a second message. */
export function readUnsentMessage(
	scope: ChatScope,
	open: () => DeviceStore | null
): ChatDraft | null {
	if (!scope.accountId.trim()) return null;
	const kept = device.read(open, key(scope)) as { id?: unknown; text?: unknown } | null;
	if (typeof kept?.id !== 'string' || typeof kept.text !== 'string' || !kept.text) return null;
	return { scope, id: kept.id, text: kept.text, state: 'editing' };
}
