// @harness-uid u_i33qhtw7n7
import { SvelteDate } from 'svelte/reactivity';
import type { HubScope } from '$reports/lib/projects-sessions/hub-home/hubScope.types';
import {
	readStoredScope,
	writeStoredScope
} from '$reports/lib/projects-sessions/hub-home/hubScope';
import type {
	PersonalChatMessage,
	PersonalWorkspaceDraft,
	PersonalWorkspaceActions,
	PersonalWorkspaceSnapshot
} from '$reports/components/projects-sessions/hub-home/hubPersonalWorkspace.types';

function buildActions(
	post: (payload: Record<string, unknown>) => Promise<void>,
	onScope: (scope: HubScope) => void,
	onChat: (agentId: string, text: string) => void
): PersonalWorkspaceActions {
	return {
		async setScope(scope: HubScope) {
			onScope(scope);
			await post({ action: 'set-scope', scope });
		},
		async createAgent(input) {
			await post({ action: 'create-agent', name: input.name, scope: input.area });
		},
		async addTool(agentId, input) {
			await post({ action: 'add-tool', agentId, tool: input.tool });
		},
		async addChannel(agentId, input) {
			await post({ action: 'add-channel', agentId, channel: input.channelId });
		},
		async removeChannel(agentId, channelId) {
			await post({ action: 'remove-channel', agentId, channel: channelId });
		},
		async sendChat(agentId, text) {
			await post({ action: 'chat-message', agentId, text });
			onChat(agentId, text);
		},
		async editDraft(id, revision, body) {
			await post({ action: 'draft-edit', id, revision, body });
		},
		async sendDraft(id, revision) {
			await post({ action: 'draft-send', id, revision });
		},
		async discardDraft(id, revision) {
			await post({ action: 'draft-discard', id, revision });
		}
	};
}

function confirmDraft(payload: Record<string, unknown>, next: PersonalWorkspaceSnapshot) {
	const { action, id, revision } = payload;
	if (action !== 'draft-edit' && action !== 'draft-send' && action !== 'draft-discard') return;
	const draft = next.drafts.find((row) => row.id === id);
	if (!draft || typeof revision !== 'number' || draft.revision !== revision + 1)
		throw new Error('Draft version not confirmed.');
	confirmStatus(action, draft, payload.body);
}

function confirmStatus(action: string, draft: PersonalWorkspaceDraft, body: unknown) {
	if (action === 'draft-send' && (draft.status !== 'sent' || !draft.receipt?.at))
		throw new Error('Delivery not confirmed.');
	if (action === 'draft-discard' && draft.status !== 'discarded')
		throw new Error('Discard not confirmed.');
	if (action === 'draft-edit' && (draft.status !== 'draft' || draft.body !== body))
		throw new Error('Edit not confirmed.');
}

async function requestUpdate(payload: Record<string, unknown>, send: typeof fetch) {
	const res = await send('/api/hub-personal', {
		method: 'POST',
		credentials: 'include',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(payload)
	});
	if (!res.ok)
		throw new Error(
			res.status === 409 ? 'Draft changed. Reload before retrying.' : 'Workspace update refused.'
		);
	return (await res.json()) as PersonalWorkspaceSnapshot;
}

/** Reactive client store for /api/hub-personal (mock mode in dev/test, local scope in live). */
export function createHubPersonalClient(
	userId = 'owner',
	channel: () => typeof fetch | null = () => fetch
) {
	const storage = typeof localStorage !== 'undefined' ? localStorage : null;
	let snapshot = $state<PersonalWorkspaceSnapshot | null>(null);
	let messages = $state<PersonalChatMessage[]>([]);

	let turn = 0;
	async function load(): Promise<void> {
		const id = ++turn,
			send = channel();
		snapshot = null;
		messages = [];
		if (!send) return;
		const data = await readPersonal(send);
		if (data && id === turn) snapshot = { ...data, messages };
	}

	async function post(payload: Record<string, unknown>): Promise<void> {
		if (!canUpdate(snapshot, payload)) return;
		const id = turn;
		const next = await sendPersonal(payload, channel());
		if (id !== turn) throw Error('Workspace changed');
		if (payload.action === 'set-scope') return;
		validatePersonal(next, payload);
		snapshot = { ...next, messages };
	}

	const actions = buildActions(
		post,
		(scope) => {
			writeStoredScope(storage, userId, scope);
			if (snapshot) snapshot = { ...snapshot, scope };
		},
		(agentId, text) => {
			const at = new SvelteDate().toISOString();
			messages = [...messages, { id: `msg-${Date.now()}`, agentId, from: 'you', text, at }];
			if (snapshot) snapshot = { ...snapshot, messages };
		}
	);

	return {
		get snapshot(): PersonalWorkspaceSnapshot | null {
			return snapshot;
		},
		get scope(): HubScope {
			return snapshot?.scope ?? readStoredScope(storage, userId);
		},
		load,
		actions
	};
}

async function readPersonal(send: typeof fetch) {
	try {
		const res = await send('/api/hub-personal', { credentials: 'include' });
		if (!res.ok) return;
		const data = (await res.json()) as PersonalWorkspaceSnapshot;
		return data;
	} catch {
		// Live production or offline fallback: scope stays locally persisted without errors.
	}
}

function canUpdate(snapshot: PersonalWorkspaceSnapshot | null, payload: Record<string, unknown>) {
	if (snapshot?.mock) return true;
	if (payload.action === 'set-scope') return false;
	throw new Error('Personal workspace updates are unavailable.');
}
async function sendPersonal(payload: Record<string, unknown>, send: typeof fetch | null) {
	if (!send) throw Error('Workspace unavailable');
	return requestUpdate(payload, send);
}
function validatePersonal(next: PersonalWorkspaceSnapshot, payload: Record<string, unknown>) {
	if (next?.mock !== true || !Array.isArray(next.drafts))
		throw new Error('Workspace update not confirmed.');
	confirmDraft(payload, next);
}
