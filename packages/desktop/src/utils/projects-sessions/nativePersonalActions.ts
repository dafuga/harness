// @harness-uid u_dkuminnb45
import { Capacitor, registerPlugin } from '@capacitor/core';
import { writeStoredScope } from '$reports/lib/projects-sessions/hub-home/hubScope';
import type { HomeOutgoingSource } from '$reports/components/projects-sessions/hub-home/hubHomeOutgoingDraft.types';
import type { PersonalWorkspaceActions } from '$reports/components/projects-sessions/hub-home/hubPersonalWorkspace.types';

/** Reads the integer pending-request badge count from the native Vault plugin, if present. */
export async function readVaultPendingCount(): Promise<number | undefined> {
	if (!Capacitor.isPluginAvailable('HarnessVault')) return undefined;
	try {
		const vault = registerPlugin<{ pendingCount?(): Promise<{ count?: number }> }>('HarnessVault');
		const count = (await vault.pendingCount?.())?.count;
		return typeof count === 'number' && Number.isSafeInteger(count) && count >= 0
			? count
			: undefined;
	} catch {
		return undefined;
	}
}

/** Opens the native Vault and returns an error message on failure, or '' on success. */
export async function openNativeVault(open?: () => Promise<void>): Promise<string> {
	try {
		await open?.();
		return '';
	} catch (error) {
		return error instanceof Error ? error.message : 'The Vault could not open.';
	}
}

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
