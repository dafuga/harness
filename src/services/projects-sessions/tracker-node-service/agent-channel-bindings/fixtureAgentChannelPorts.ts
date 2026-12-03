// @harness-uid u_g5v5aaeo2w
import type { PlatformAdapter } from '../../../../core/agents-providers/platformAdapter.types';
import type { AgentChannelHostPorts } from '../../../agents-providers/AgentChannelHostService.types';
import type { AgentChannelSource } from '../../../agents-providers/AgentChannelService.types';
import type { AgentChannelConfig } from './agentChannelConfig.types';

export function fixtureAgentChannelPorts(
	config: AgentChannelConfig
): Omit<AgentChannelHostPorts, 'publishDraft'> {
	return {
		sources: config.installations,
		adapter: (source) => fixtureAdapter(config, source),
		answer: async () => 'The mock release notes are ready.'
	};
}

function fixtureAdapter(config: AgentChannelConfig, source: AgentChannelSource): PlatformAdapter {
	const bindings = config.bindings.filter(
		(binding) =>
			binding.platform === source.platform && binding.installationId === source.installationId
	);
	return {
		identity: async () => ({
			workspaceId: source.installationId,
			botId: 'fixture',
			botUserId: 'fixture'
		}),
		async subscribe(receive, signal) {
			for (const [index, binding] of bindings.entries()) {
				if (signal.aborted) return;
				await receive(
					{
						id: `fixture-${binding.id}-${binding.revision}`,
						channelId: binding.channelId,
						senderId: binding.senderIds[0],
						messageId:
							source.platform === 'slack'
								? `1796000000.${String(index).padStart(6, '0')}`
								: String(index + 1),
						text: 'Can you check the mock release notes?'
					},
					signal
				);
			}
		},
		async send(message) {
			return {
				status: 'sent',
				auditRecorded: true,
				requestId: 'fixture',
				receipt: { channelId: message.channelId, messageId: 'mock-receipt' }
			};
		}
	};
}
