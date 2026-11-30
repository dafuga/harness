import { writeStoredScope } from '$reports/lib/projects-sessions/hub-home/hubScope';
import type { HomeOutgoingSource } from '$reports/components/projects-sessions/hub-home/hubHomeOutgoingDraft.types';
import type { PersonalWorkspaceActions } from '$reports/components/projects-sessions/hub-home/hubPersonalWorkspace.types';

/** Bridges HubPersonalWorkspace actions onto the native Mac/iPhone outgoing bridge. */
export function nativePersonalActions(
	outgoing: () => HomeOutgoingSource | undefined,
	sync: () => void
): PersonalWorkspaceActions {
	const storage = typeof localStorage !== 'undefined' ? localStorage : null;
	return {
		async setScope(scope) {
			writeStoredScope(storage, 'owner', scope);
		},
		async createAgent() {},
		async addTool() {},
		async addChannel() {},
		async removeChannel() {},
		async sendChat() {},
		async editDraft(id, revision, body) {
			const bridge = outgoing();
			if (!bridge) return;
			await bridge.write({ id, revision, action: 'edit', message: { to: [], cc: [], body } });
			sync();
		},
		async sendDraft(id, revision) {
			const bridge = outgoing();
			if (!bridge) return;
			await bridge.write({ id, revision, action: 'send' });
			sync();
		},
		async discardDraft(id, revision) {
			const bridge = outgoing();
			if (!bridge) return;
			await bridge.write({ id, revision, action: 'discard' });
			sync();
		}
	};
}
