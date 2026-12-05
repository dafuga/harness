import { DatabaseSync } from 'node:sqlite';
import { expect, onTestFinished, test, vi } from 'vitest';
import { composeAgentChannels } from '../../../src/services/projects-sessions/tracker-native-runtime-service/composeAgentChannels';
import { parseAgentChannelSettings } from '../../../src/services/projects-sessions/tracker-node-service/configuredAgentChannels';
import { TrackerPersistenceService } from '../../../src/services/projects-sessions/TrackerPersistenceService';

const source = { platform: 'slack', installationId: 'test-workspace' } as const;
const binding = {
	...source,
	id: 'private-group',
	revision: 1,
	agentId: 'helper',
	channelId: 'C12345678',
	account: 'Harness fixture',
	senderIds: ['U12345678']
};
const settings = {
	environment: 'development',
	installations: [
		{
			...source,
			workspaceId: 'T12345678',
			appId: 'A12345678',
			botId: 'B12345678',
			botUserId: 'U87654321'
		}
	],
	agents: [{ id: 'helper', itemId: 'item123456' }],
	bindings: [binding]
};

test('loads only exact room bindings and defaults to owner review', async () => {
	const parsed = parseAgentChannelSettings(settings);
	await expect(parsed.findBinding(binding)).resolves.toMatchObject({ replyMode: 'review' });
	await expect(parsed.findBinding({ ...binding, channelId: 'C00000000' })).resolves.toBeUndefined();
	await expect(parsed.itemForAgent(binding.agentId)).resolves.toBe(settings.agents[0].itemId);
	expect(() =>
		parseAgentChannelSettings({
			...settings,
			bindings: [binding, { ...binding, id: 'duplicate' }]
		})
	).toThrow('Duplicate agent channel binding');
	expect(() =>
		parseAgentChannelSettings({
			...settings,
			bindings: [{ ...binding, agentId: 'unknown' }]
		})
	).toThrow('unavailable agent or installation');
});

test('mock runtime composes registered adapters and an actual Tracker draft without real drivers', async () => {
	vi.stubEnv('HARNESS_AGENT_CHANNEL_MOCK', '1');
	const database = new DatabaseSync(':memory:');
	onTestFinished(() => {
		vi.unstubAllEnvs();
		database.close();
	});
	const store = new TrackerPersistenceService(database, 'hub');
	store.appendLocal({ itemId: settings.agents[0].itemId, fields: { title: 'Mock fixture' } });
	const log = vi.fn();
	const agentChannels = parseAgentChannelSettings(settings, log);
	expect(() => agentChannels.live()).toThrow('require Vault and agent drivers');
	const { service, channels } = composeAgentChannels(store, {
		node: 'fixture',
		role: 'hub',
		agentChannels
	});
	const signal = new AbortController().signal;
	await channels!.subscribe(source, signal);
	await channels!.processNext(signal);
	const owner = { kind: 'owner', by: 'Daniel' } as const;
	const [draft] = service!.list(owner);
	expect(draft.message).toMatchObject({
		to: [binding.channelId],
		body: 'The mock release notes are ready.'
	});
	expect(log).toHaveBeenCalledWith('MOCK agent channels');
	const delivery = await service!.send({ id: draft.id, revision: draft.revision }, owner);
	expect(delivery).toMatchObject({ status: 'sent', receipt: { reference: 'mock-receipt' } });
});

test('suppresses channel effects on a held hub or spoke even with configured drivers', () => {
	const database = new DatabaseSync(':memory:');
	onTestFinished(() => database.close());
	const store = new TrackerPersistenceService(database, 'hub');
	const agentChannels = parseAgentChannelSettings(settings);
	const base = { node: 'fixture', agentChannels };
	expect(
		composeAgentChannels(store, { ...base, role: 'hub', hostEffectsHeld: true }).channels
	).toBeUndefined();
	expect(composeAgentChannels(store, { ...base, role: 'spoke' })).toEqual({});
});
