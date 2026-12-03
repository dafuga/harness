// @harness-uid u_xwts3rioql
// @harness-uid u_natpers01c
import type { HubScope } from '../../../../reports/src/lib/projects-sessions/hub-home/hubScope.types';
import {
	readStoredScope,
	writeStoredScope
} from '../../../../reports/src/lib/projects-sessions/hub-home/hubScope';
import type { HomeOutgoingSource } from '../../../../reports/src/components/projects-sessions/hub-home/hubHomeOutgoingDraft.types';
import type {
	HomePersonalSource,
	PersonalWorkspaceActions,
	PersonalWorkspaceSnapshot
} from '../../../../reports/src/components/projects-sessions/hub-home/hubPersonalWorkspace.types';

function isSnapshot(value: unknown): value is PersonalWorkspaceSnapshot {
	return Boolean(
		value && typeof value === 'object' && Array.isArray((value as { agents?: unknown }).agents)
	);
}

function buildAgentWriters(write: (payload: Record<string, unknown>) => Promise<void>) {
	const createAgent: NonNullable<PersonalWorkspaceActions['createAgent']> = (input) =>
		write({
			action: 'create-agent',
			name: input.name,
			scope: input.area,
			instructions: input.instructions,
			follows: input.follows,
			tools: input.tools
		});
	const addTool: NonNullable<PersonalWorkspaceActions['addTool']> = (agentId, input) =>
		write({ action: 'add-tool', agentId, tool: input.tool, readScope: input.readScope });
	const addChannel: NonNullable<PersonalWorkspaceActions['addChannel']> = (agentId, input) =>
		write({
			action: 'add-channel',
			agentId,
			channel: input.channelId,
			platform: input.platform,
			behavior: input.behavior
		});
	const removeChannel: NonNullable<PersonalWorkspaceActions['removeChannel']> = (id, channel) =>
		write({ action: 'remove-channel', agentId: id, channel });
	return { createAgent, addTool, addChannel, removeChannel };
}

function buildDraftWriters(outgoing: () => HomeOutgoingSource | undefined, sync: () => void) {
	const run = async (payload: Parameters<HomeOutgoingSource['write']>[0]) => {
		const bridge = outgoing();
		if (!bridge) return;
		await bridge.write(payload);
		sync();
	};
	return {
		editDraft: (id: string, revision: number, body: string) =>
			run({ id, revision, action: 'edit', message: { to: [], cc: [], body } }),
		sendDraft: (id: string, revision: number) => run({ id, revision, action: 'send' }),
		discardDraft: (id: string, revision: number) => run({ id, revision, action: 'discard' })
	};
}

function buildNativePersonalActions(deps: {
	canWrite: () => boolean;
	write: (payload: Record<string, unknown>) => Promise<void>;
	onScope: (scope: HubScope) => void;
	outgoing: () => HomeOutgoingSource | undefined;
	sync: () => void;
}): PersonalWorkspaceActions {
	const { canWrite, write, onScope, outgoing, sync } = deps;
	const writers = buildAgentWriters(write);
	return {
		async setScope(scope) {
			onScope(scope);
			await write({ action: 'set-scope', scope });
		},
		get createAgent() {
			return canWrite() ? writers.createAgent : undefined;
		},
		get addTool() {
			return canWrite() ? writers.addTool : undefined;
		},
		get addChannel() {
			return canWrite() ? writers.addChannel : undefined;
		},
		get removeChannel() {
			return canWrite() ? writers.removeChannel : undefined;
		},
		...buildDraftWriters(outgoing, sync)
	};
}

/** Reactive native Work/Personal client synced with /api/hub-personal on Mac and iPhone. */
export function nativePersonalClient(
	personalSource: () => HomePersonalSource | undefined,
	outgoing: () => HomeOutgoingSource | undefined,
	sync: () => void
) {
	const storage = typeof localStorage !== 'undefined' ? localStorage : null;
	let snapshot = $state<PersonalWorkspaceSnapshot | null>(null);
	let writable = $state(false);
	const adopt = (data: unknown) => {
		if (!isSnapshot(data)) return;
		snapshot = data;
		writable = true;
		writeStoredScope(storage, 'owner', data.scope);
	};
	const call = async (run: (source: HomePersonalSource) => Promise<unknown>) => {
		const source = personalSource();
		if (!source) return;
		try {
			adopt(await run(source));
		} catch {
			// Offline or signed out: keep locally cached scope without errors.
		}
	};
	const actions = buildNativePersonalActions({
		canWrite: () => writable || Boolean(personalSource()),
		write: (payload) => call((source) => source.write(payload)),
		onScope: (scope) => {
			writeStoredScope(storage, 'owner', scope);
			if (snapshot) snapshot = { ...snapshot, scope };
		},
		outgoing,
		sync
	});
	return {
		get snapshot(): PersonalWorkspaceSnapshot | null {
			return snapshot;
		},
		get scope(): HubScope {
			return snapshot?.scope ?? readStoredScope(storage, 'owner');
		},
		load: () => call((source) => source.read()),
		actions
	};
}
