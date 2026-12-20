import type {
	ChatDelivery,
	ChatDraft,
	ChatHistory,
	ChatIntent,
	ChatScope
} from './chatFactory.types';

function key(scope: ChatScope) {
	return JSON.stringify([
		scope.accountId,
		scope.instanceId,
		scope.target,
		scope.agentId,
		scope.itemId
	]);
}

export function orderedHistory(scope: ChatScope, history: ChatHistory) {
	if (key(scope) !== key(history.scope)) return null;
	return [...history.messages].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

/** Pure transitions. The host retains the returned drafts and owns UUIDs, speech and transport. */
export const ChatFactory = {
	project(scope: ChatScope, history: ChatHistory | null, drafts: readonly ChatDraft[]) {
		return {
			messages: history && orderedHistory(scope, history),
			draft: drafts.find((draft) => key(draft.scope) === key(scope)) ?? null
		};
	},

	edit(
		drafts: readonly ChatDraft[],
		scope: ChatScope,
		id: string,
		text: string
	): readonly ChatDraft[] {
		const current = drafts.find((draft) => key(draft.scope) === key(scope));
		if (current && current.state !== 'editing') return drafts;
		if (!current && (!id.trim() || drafts.some((draft) => draft.id === id))) return drafts;
		const next: ChatDraft = { scope, id: current?.id ?? id, text, state: 'editing' };
		return [...drafts.filter((draft) => draft !== current), next];
	},

	speech(draft: ChatDraft): ChatIntent | null {
		const { scope, id, text } = draft;
		return draft.state === 'editing' ? { scope, id, text } : null;
	},

	transcribe(draft: ChatDraft, request: ChatIntent, transcript: string) {
		const clean = transcript.trim();
		if (
			draft.state !== 'editing' ||
			key(request.scope) !== key(draft.scope) ||
			request.id !== draft.id ||
			request.text !== draft.text ||
			!clean
		)
			return draft;
		const sep = /\s$/.test(draft.text) ? '' : ' ';
		const text = draft.text.trim() ? `${draft.text}${sep}${clean}` : clean;
		return { ...draft, text };
	},

	send(draft: ChatDraft) {
		if (
			!draft.id.trim() ||
			!draft.text.trim() ||
			(draft.state !== 'editing' && draft.state !== 'failed')
		)
			return null;
		const { scope, id, text } = draft;
		return {
			draft: { ...draft, state: 'sending' as const },
			intent: { scope, id, text },
			headers: { 'content-type': 'application/json', 'x-hub-chat': 'scoped' }
		};
	},

	poll(draft: ChatDraft) {
		if (draft.state !== 'accepted' && draft.state !== 'sending') return null;
		const { scope, id, text } = draft;
		return {
			intent: { scope, id, text },
			headers: { 'content-type': 'application/json', 'x-hub-chat': 'receipt' }
		};
	},

	receive(draft: ChatDraft, receipt: ChatDelivery): ChatDraft | null {
		if (
			draft.state === 'editing' ||
			receipt.id !== draft.id ||
			key(receipt.scope) !== key(draft.scope)
		)
			return draft;
		if (receipt.status === 'sent') return null;
		if (draft.state === 'failed' && receipt.status === 'queued') return draft;
		return { ...draft, state: receipt.status === 'queued' ? 'accepted' : 'failed' };
	}
};
