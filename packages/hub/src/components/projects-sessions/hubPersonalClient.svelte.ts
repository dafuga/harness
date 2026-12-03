// @harness-uid u_i33qhtw7n7
import { SvelteDate } from 'svelte/reactivity';
import type { HubScope } from '$reports/lib/projects-sessions/hub-home/hubScope.types';
import {
	readStoredScope,
	writeStoredScope
} from '$reports/lib/projects-sessions/hub-home/hubScope';
import type {
	PersonalChatMessage,
	PersonalWorkspaceActions,
	PersonalWorkspaceSnapshot
} from '$reports/components/projects-sessions/hub-home/hubPersonalWorkspace.types';

const outgoingPath = '/api/outgoing-drafts';

function isSnapshot(value: unknown): value is PersonalWorkspaceSnapshot {
	return Boolean(
		value && typeof value === 'object' && Array.isArray((value as { agents?: unknown }).agents)
	);
}

async function postLiveOutgoing(payload: Record<string, unknown>): Promise<void> {
	await fetch(outgoingPath, {
		method: 'POST',
		credentials: 'include',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(payload)
	});
}

function buildHubPersonalActions(deps: {
	isMock: () => boolean;
	post: (payload: Record<string, unknown>) => Promise<boolean>;
	onScope: (scope: HubScope) => void;
	onMockChat: (agentId: string, text: string) => Promise<void>;
}): PersonalWorkspaceActions {
	const { isMock, post, onScope, onMockChat } = deps;
	return {
		async setScope(scope) {
			onScope(scope);
			await post({ action: 'set-scope', scope });
		},
		async createAgent({ name, area, instructions, follows, tools }) {
			await post({ action: 'create-agent', name, scope: area, instructions, follows, tools });
		},
		async addTool(agentId, { tool, readScope }) {
			await post({ action: 'add-tool', agentId, tool, readScope });
		},
		async addChannel(agentId, { channelId, platform, behavior }) {
			await post({ action: 'add-channel', agentId, channel: channelId, platform, behavior });
		},
		async removeChannel(agentId, channel) {
			await post({ action: 'remove-channel', agentId, channel });
		},
		get sendChat() {
			return isMock() ? onMockChat : undefined;
		},
		async editDraft(id, revision, body) {
			if (isMock()) await post({ action: 'draft-edit', id, revision, body });
			else await postLiveOutgoing({ id, revision, action: 'edit', message: { body } });
		},
		async sendDraft(id, revision) {
			if (isMock()) await post({ action: 'draft-send', id, revision });
			else await postLiveOutgoing({ id, revision, action: 'send' });
		},
		async discardDraft(id, revision) {
			if (isMock()) await post({ action: 'draft-discard', id, revision });
			else await postLiveOutgoing({ id, revision, action: 'discard' });
		}
	};
}

function applyPersonalResponse(
	current: PersonalWorkspaceSnapshot | null,
	messages: PersonalChatMessage[],
	data: unknown
): { snapshot: PersonalWorkspaceSnapshot | null; scope?: HubScope } {
	if (isSnapshot(data)) return { snapshot: { ...data, messages }, scope: data.scope };
	if (data && typeof data === 'object' && 'scope' in data && current) {
		const scope = (data as { scope: HubScope }).scope;
		return { snapshot: { ...current, scope }, scope };
	}
	return { snapshot: current };
}

/** Reactive client store for /api/hub-personal (persisted owner store in live, mock store in dev/test). */
export function createHubPersonalClient(userId = 'owner') {
	const storage = typeof localStorage !== 'undefined' ? localStorage : null;
	let snapshot = $state<PersonalWorkspaceSnapshot | null>(null);
	let messages = $state<PersonalChatMessage[]>([]);
	const adopt = (data: unknown) => {
		const next = applyPersonalResponse(snapshot, messages, data);
		snapshot = next.snapshot;
		if (next.scope) writeStoredScope(storage, userId, next.scope);
	};
	async function load(): Promise<void> {
		try {
			const res = await fetch('/api/hub-personal', { credentials: 'include' });
			if (res.ok) adopt(await res.json());
		} catch {
			// Offline fallback: scope stays locally persisted without errors.
		}
	}
	async function post(payload: Record<string, unknown>): Promise<boolean> {
		const res = await fetch('/api/hub-personal', {
			method: 'POST',
			credentials: 'include',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(payload)
		});
		if (!res.ok) return false;
		adopt(await res.json());
		return true;
	}
	const actions = buildHubPersonalActions({
		isMock: () => Boolean(snapshot?.mock),
		post,
		onScope: (scope) => {
			writeStoredScope(storage, userId, scope);
			if (snapshot) snapshot = { ...snapshot, scope };
		},
		onMockChat: async (agentId, text) => {
			const at = new SvelteDate().toISOString();
			messages = [...messages, { id: `msg-${Date.now()}`, agentId, from: 'you', text, at }];
			if (snapshot) snapshot = { ...snapshot, messages };
			await post({ action: 'chat-message', agentId, text });
		}
	});
	return {
		get snapshot() {
			return snapshot;
		},
		get scope() {
			return snapshot?.scope ?? readStoredScope(storage, userId);
		},
		load,
		actions
	};
}
