import { DatabaseSync } from 'node:sqlite';
import { onTestFinished, vi } from 'vitest';
import { TrackerSyncAuthService } from '../../src/services/networking-security/TrackerSyncAuthService';
import type { NativeAgentChannelOptions } from '../../src/services/projects-sessions/tracker-native-runtime-service/composeAgentChannels.types';
import { TrackerNativeRuntimeService } from '../../src/services/projects-sessions/TrackerNativeRuntimeService';

export const now = () => 1795815000000;
export const itemId = 'drafttask1';
export const id = '77ecc6dd-7d69-4c9c-9981-2804ecc6f93c';
export const fleetPath = '/sync/outgoing-drafts';
export const ownerPath = '/sync/owner/outgoing-drafts';

export const draft = {
	id,
	itemId,
	message: {
		channel: 'gmail',
		account: 'fixture',
		to: ['recipient@example.test'],
		cc: [],
		body: 'Private fixture text'
	}
};

/** A hub runtime with fleet and owner sync keys and a fake outgoing provider. */
export function outgoingDraftFixture(agentChannels?: NativeAgentChannelOptions) {
	vi.useFakeTimers({ now: now() });
	onTestFinished(() => {
		vi.useRealTimers();
	});
	const database = new DatabaseSync(':memory:');
	onTestFinished(() => database.close());
	const fleet = new TrackerSyncAuthService('synthetic-fleet-key');
	const owner = new TrackerSyncAuthService('synthetic-owner-key');
	const send = vi.fn(async () => ({
		kind: 'sent' as const,
		receipt: { reference: 'fixture-delivery' }
	}));
	const runtime = new TrackerNativeRuntimeService(database, {
		node: 'hub',
		role: 'hub',
		now,
		syncResponder: { auth: fleet, outgoingOwnerAuth: owner },
		outgoingProvider: () => send,
		agentChannels
	});
	runtime.store.appendLocal({ itemId, fields: { title: 'Fixture draft task' } });
	const call = (pathAndQuery: string, input?: object, key?: TrackerSyncAuthService) => {
		const body = input === undefined ? undefined : JSON.stringify(input);
		const method = body === undefined ? 'GET' : 'POST';
		const signature = { method, pathAndQuery, body };
		const headers = new Headers({
			'x-tracker-node': 'agent-host',
			'x-tracker-as': 'Daniel',
			...(key && { authorization: key.authorizationHeader(signature) })
		});
		return runtime.sync!.handle({
			...signature,
			body: new Request('https://fixture.test', { method, body }).body,
			headers
		});
	};
	return { fleet, owner, call, send };
}
