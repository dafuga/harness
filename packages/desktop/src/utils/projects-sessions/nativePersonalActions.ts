// @harness-uid u_dkuminnb45
import { Capacitor, registerPlugin } from '@capacitor/core';
import { writeStoredScope } from '$reports/lib/projects-sessions/hub-home/hubScope';
import type {
	HomeOutgoingDraft,
	HomeOutgoingSource,
	HomeOutgoingAction
} from '$reports/components/projects-sessions/hub-home/hubHomeOutgoingDraft.types';
import type { PersonalWorkspaceActions } from '$reports/components/projects-sessions/hub-home/hubPersonalWorkspace.types';

function validVaultCount(result?: {
	count?: unknown;
	paired?: unknown;
	verified?: unknown;
	stale?: unknown;
}): number | undefined {
	if (result?.paired !== true || result.verified !== true || result.stale === true)
		return undefined;
	return typeof result.count === 'number' && Number.isSafeInteger(result.count) && result.count >= 0
		? result.count
		: undefined;
}

/** Reads the pending-request count only when the native Vault confirms verified paired data. */
export async function readVaultPendingCount(): Promise<number | undefined> {
	if (!Capacitor.isPluginAvailable('HarnessVault')) return undefined;
	try {
		const vault = registerPlugin<{
			pendingCount?(): Promise<{
				count?: unknown;
				paired?: unknown;
				verified?: unknown;
				stale?: unknown;
			}>;
		}>('HarnessVault');
		return validVaultCount(await vault.pendingCount?.());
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

async function writeDraft(bridge: HomeOutgoingSource, input: HomeOutgoingAction) {
	const result = await bridge.write(input);
	if (result?.id !== input.id || result.delivery !== 'idle')
		throw new Error('Draft update not confirmed.');
	if (input.action === 'edit') {
		if (
			result.status !== 'draft' ||
			result.revision !== input.revision + 1 ||
			result.message.body !== input.message.body
		)
			throw new Error('Edit not confirmed.');
		return;
	}
	confirmFinalAction(input, result);
}

function confirmFinalAction(input: HomeOutgoingAction, result: HomeOutgoingDraft) {
	if (result.revision !== input.revision && result.revision !== input.revision + 1)
		throw new Error('Draft version changed.');
	if (
		input.action === 'send'
			? result.status !== 'sent' || !result.receipt
			: result.status !== 'discarded'
	)
		throw new Error('Draft action not confirmed.');
}

/** Bridges HubPersonalWorkspace actions onto the native Mac/iPhone outgoing bridge. */
export function nativePersonalActions(
	outgoing: () => HomeOutgoingSource | undefined,
	sync: () => void
): PersonalWorkspaceActions {
	function requireBridge() {
		const bridge = outgoing();
		if (!bridge) throw new Error('Draft actions are unavailable.');
		return bridge;
	}
	const storage = typeof localStorage !== 'undefined' ? localStorage : null;
	return {
		async setScope(scope) {
			writeStoredScope(storage, 'owner', scope);
		},
		async createAgent() {},
		async addTool() {},
		async addChannel() {},
		async removeChannel() {},
		async sendChat() {
			throw new Error('Personal chat is unavailable on this device.');
		},
		async editDraft(id, revision, body) {
			const bridge = requireBridge();
			const draft = (await bridge.read()).find((row) => row.id === id && row.revision === revision);
			if (
				draft?.status !== 'draft' ||
				draft.delivery === 'sending' ||
				draft.delivery === 'unconfirmed'
			)
				throw new Error('Reload the draft before editing.');
			const { to, cc, subject } = draft.message;
			await writeDraft(bridge, {
				id,
				revision,
				action: 'edit',
				message: { to, cc, subject, body }
			});
			sync();
		},
		async sendDraft(id, revision) {
			await writeDraft(requireBridge(), { id, revision, action: 'send' });
			sync();
		},
		async discardDraft(id, revision) {
			await writeDraft(requireBridge(), { id, revision, action: 'discard' });
			sync();
		}
	};
}
