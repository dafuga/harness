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

type Post = (payload: Record<string, unknown>) => Promise<boolean>;

/** The actions the live Hub can carry out: the switch is kept locally, drafts go to the server. */
function liveActions(post: Post, onScope: (scope: HubScope) => void): PersonalWorkspaceActions {
	return {
		async setScope(scope: HubScope) {
			onScope(scope);
			await post({ action: 'set-scope', scope });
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

/** Agent and chat actions only the mock store saves; the live Hub has nowhere to keep them yet. */
function mockOnlyActions(
	post: Post,
	onChat: (agentId: string, text: string) => void
): Partial<PersonalWorkspaceActions> {
	return {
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
			onChat(agentId, text);
			await post({ action: 'chat-message', agentId, text });
		}
	};
}

/** Reactive client store for /api/hub-personal (mock mode in dev/test, local scope in live). */
export function createHubPersonalClient(userId = 'owner') {
	const storage = typeof localStorage !== 'undefined' ? localStorage : null;
	let snapshot = $state<PersonalWorkspaceSnapshot | null>(null);
	let messages = $state<PersonalChatMessage[]>([]);

	async function load(): Promise<void> {
		try {
			const res = await fetch('/api/hub-personal', { credentials: 'include' });
			if (!res.ok) return;
			const data = (await res.json()) as PersonalWorkspaceSnapshot;
			snapshot = { ...data, messages };
		} catch {
			// Live production or offline fallback: scope stays locally persisted without errors.
		}
	}

	async function post(payload: Record<string, unknown>): Promise<boolean> {
		if (!snapshot?.mock) return false;
		const res = await fetch('/api/hub-personal', {
			method: 'POST',
			credentials: 'include',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(payload)
		});
		if (!res.ok) return false;
		const next = (await res.json()) as PersonalWorkspaceSnapshot;
		snapshot = { ...next, messages };
		return true;
	}

	const live = liveActions(post, (scope) => {
		writeStoredScope(storage, userId, scope);
		if (snapshot) snapshot = { ...snapshot, scope };
	});
	const mockOnly = mockOnlyActions(post, (agentId, text) => {
		const at = new SvelteDate().toISOString();
		messages = [...messages, { id: `msg-${Date.now()}`, agentId, from: 'you', text, at }];
	});

	return {
		get snapshot(): PersonalWorkspaceSnapshot | null {
			return snapshot;
		},
		get scope(): HubScope {
			return snapshot?.scope ?? readStoredScope(storage, userId);
		},
		load,
		/** Mock mode adds the agent and chat actions; live offers only what it can save. */
		get actions(): PersonalWorkspaceActions {
			return snapshot?.mock ? { ...live, ...mockOnly } : live;
		}
	};
}
