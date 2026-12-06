// @harness-uid u_ap7k3icgxi
import type { AgentChannelConfig } from './agent-channel-bindings/agentChannelConfig.types';
import type { NativeAgentChannelOptions } from '../tracker-native-runtime-service/composeAgentChannels.types';
import { readPrivateJson } from './trackerNodeConfig';
import type { TrackerNodeConfig } from './trackerNodeConfig.types';
import { agentChannelConfig } from './agent-channel-bindings/agentChannelConfig';
import type { AgentChannelSource } from '../../agents-providers/AgentChannelService.types';
import { fixtureAgentChannelPorts } from './agent-channel-bindings/fixtureAgentChannelPorts';
import { liveAgentChannelPorts } from './agent-channel-bindings/liveAgentChannelPorts';
import type { AgentChannelSettingsInput } from './configuredAgentChannels.types';
import { TrackerTaskBindingUnavailableError } from './TrackerTaskBindingUnavailableError';

export function configuredAgentChannels(
	node: Pick<TrackerNodeConfig, 'role' | 'hostEffects'>,
	path: string | undefined
): NativeAgentChannelOptions | undefined {
	if (!path || node.role !== 'hub' || node.hostEffects?.mode === 'held') return undefined;
	return parseAgentChannelSettings(readPrivateJson(path) as AgentChannelSettingsInput);
}

export function parseAgentChannelSettings(
	value: AgentChannelSettingsInput,
	log: (message: string) => void = console.log
): NativeAgentChannelOptions {
	const config = agentChannelConfig.parse(value);
	const agents = uniqueMap(config.agents, ({ id }) => id);
	const installations = uniqueMap(config.installations, scope);
	const bindings = uniqueMap(config.bindings, (binding) => room(binding));
	uniqueMap(config.bindings, ({ id }) => id);
	for (const binding of bindings.values()) {
		if (!validRoomAgents(binding, agents) || !installations.has(scope(binding)))
			throw new TypeError('Agent channel binding refers to an unavailable agent or installation');
	}
	return {
		environment: config.environment,
		rooms: [...bindings.values()].map(publicRoom),
		findBinding: async (query) => bindings.get(room(query)),
		itemForAgent: async (agentId) => {
			const agent = agents.get(agentId);
			if (!agent) throw new TrackerTaskBindingUnavailableError('Tracker task binding unavailable');
			return agent.itemId;
		},
		log,
		live: () => liveAgentChannelPorts(config),
		fixtures: () => fixtureAgentChannelPorts(config)
	};
}

function room(entry: AgentChannelSource & { channelId: string }): string {
	return JSON.stringify([entry.platform, entry.installationId, entry.channelId]);
}

function scope(entry: AgentChannelSource): string {
	return JSON.stringify([entry.platform, entry.installationId]);
}

function uniqueMap<T>(entries: T[], key: (entry: T) => string): ReadonlyMap<string, T> {
	const values = new Map(entries.map((entry) => [key(entry), entry]));
	if (values.size !== entries.length) throw new TypeError('Duplicate agent channel binding');
	return values;
}

function publicRoom(binding: AgentChannelConfig['bindings'][number]) {
	const { name, installationLabel, eligibleAgentIds, initiallyConnected, ...privateBinding } =
		binding;
	return {
		binding: privateBinding,
		name: name ?? 'Configured room',
		installation:
			installationLabel ?? (binding.platform === 'slack' ? 'Slack workspace' : 'Telegram bot'),
		agentIds: eligibleAgentIds ?? [binding.agentId],
		initiallyConnected
	};
}

function validRoomAgents(
	binding: AgentChannelConfig['bindings'][number],
	agents: ReadonlyMap<string, unknown>
) {
	const ids = binding.eligibleAgentIds ?? [binding.agentId];
	return ids.includes(binding.agentId) && ids.every((id) => agents.has(id));
}
