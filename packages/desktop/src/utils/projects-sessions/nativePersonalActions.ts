// @harness-uid u_dkuminnb45
import { Capacitor, registerPlugin } from '@capacitor/core';
import {
	readStoredScope,
	writeStoredScope
} from '$reports/lib/projects-sessions/hub-home/hubScope';
import type { HomeOutgoingSource } from '$reports/components/projects-sessions/hub-home/hubHomeOutgoingDraft.types';
import type {
	HomePersonalSource,
	PersonalWorkspaceActions,
	PersonalWorkspaceSnapshot
} from '$reports/components/projects-sessions/hub-home/hubPersonalWorkspace.types';

export { readStoredScope, writeStoredScope };
export type {
	HomeOutgoingSource,
	HomePersonalSource,
	PersonalWorkspaceActions,
	PersonalWorkspaceSnapshot
};

/** Reads the integer pending-request badge count from the native Vault plugin, if present. */
export async function readVaultPendingCount(): Promise<number> {
	if (!Capacitor.isPluginAvailable('HarnessVault')) return 0;
	try {
		const vault = registerPlugin<{ pendingCount?(): Promise<{ count?: number }> }>('HarnessVault');
		const count = (await vault.pendingCount?.())?.count;
		return typeof count === 'number' && count > 0 ? Math.floor(count) : 0;
	} catch {
		return 0;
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
