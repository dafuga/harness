// @harness-uid u_wjxir34bgj
import { SlackAdapter } from '../../../../adapters/agents-providers/SlackAdapter';
import { TelegramAdapter } from '../../../../adapters/agents-providers/TelegramAdapter';
import {
	controlledTrackerExecutable,
	runTrackerHostCommand
} from '../../../../adapters/projects-sessions/tracker-host-process-adapter/trackerHostCommand';
import { telegramVaultTransport } from '../../../../adapters/agents-providers/telegram-adapter/telegramVaultTransport';
import { PlatformAuditLogRepository } from '../../../../repositories/agents-providers/PlatformAuditLogRepository';
import { PlatformAdapterRegistryService } from '../../../agents-providers/PlatformAdapterRegistryService';
import type { AgentChannelHostPorts } from '../../../agents-providers/AgentChannelHostService.types';
import type { AgentChannelConfig, SlackInstallation } from './agentChannelConfig.types';
import { ConfiguredAgentError } from './ConfiguredAgentError';
import { SlackVaultBindingUnavailableError } from './SlackVaultBindingUnavailableError';

export function liveAgentChannelPorts(
	config: AgentChannelConfig
): Omit<AgentChannelHostPorts, 'publishDraft'> {
	const log = new PlatformAuditLogRepository(required(config.auditPath));
	const registry = new PlatformAdapterRegistryService();
	for (const installation of config.installations) {
		const { platform, installationId } = installation;
		const channels = config.bindings
			.filter((entry) => entry.platform === platform && entry.installationId === installationId)
			.map(({ channelId }) => channelId);
		if (!channels.length) continue;
		const audit = log.append.bind(log);
		const adapter =
			installation.platform === 'slack'
				? slackChannelAdapter(installation, { channels, audit, environment: config.environment })
				: new TelegramAdapter({
						...installation,
						channels,
						audit,
						transport: telegramVaultTransport(required(installation.driver))
					});
		registry.register(platform, installationId, adapter);
	}
	const drivers = new Map(
		config.agents.map(({ id, driver }) => [id, controlledTrackerExecutable(required(driver))])
	);
	return {
		sources: config.installations.filter((source) =>
			config.bindings.some(
				(binding) =>
					binding.platform === source.platform && binding.installationId === source.installationId
			)
		),
		adapter: ({ platform, installationId }) => registry.resolve(platform, installationId),
		answer: async (turn, signal) => {
			const executable = drivers.get(turn.agentId);
			if (!executable) throw new ConfiguredAgentError('Configured agent unavailable');
			const { id, conversationId, event } = turn;
			const result = await runTrackerHostCommand(executable, [], signal, {
				input: JSON.stringify({ id, conversationId, text: event.text }),
				maxBuffer: 32768
			});
			if (result.code !== 0) throw new ConfiguredAgentError('Configured agent turn failed');
			return parseAgentAnswer(result.stdout);
		}
	};
}

function slackChannelAdapter(
	config: SlackInstallation,
	options: {
		channels: string[];
		audit: PlatformAuditLogRepository['append'];
		environment: AgentChannelConfig['environment'];
	}
): SlackAdapter {
	const bot = controlledTrackerExecutable(required(config.botDriver));
	const socket = controlledTrackerExecutable(required(config.socketDriver));
	const { workspaceId, installationId, appId, botId, botUserId } = config;
	return new SlackAdapter({
		installation: {
			workspaceId,
			installationId,
			appId,
			botId,
			botUserId,
			project: 'harness',
			environment: options.environment
		},
		channels: options.channels,
		receive: 'mentions',
		audit: options.audit,
		vault: {
			async withToken(scope, use) {
				const driver = scope.purpose === 'bot' ? bot : socket;
				const result = await runTrackerHostCommand(driver, [], AbortSignal.timeout(5000), {
					maxBuffer: 8192
				});
				if (result.code !== 0)
					throw new SlackVaultBindingUnavailableError('Slack Vault binding unavailable');
				return use(result.stdout.trim());
			}
		}
	});
}

function parseAgentAnswer(stdout: string): string {
	try {
		const result: unknown = JSON.parse(stdout);
		if (result && typeof result === 'object' && 'text' in result && typeof result.text === 'string')
			return result.text;
	} catch {
		// The driver output is private and never included in the failure.
	}
	throw new ConfiguredAgentError('Configured agent returned an invalid answer');
}

function required(value: string | undefined): string {
	if (!value) throw new TypeError('Live agent channels require Vault and agent drivers');
	return value;
}
