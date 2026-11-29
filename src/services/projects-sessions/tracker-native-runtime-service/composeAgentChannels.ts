import { AgentChannelRepository } from '../../../repositories/agents-providers/AgentChannelRepository';
import { AgentChannelHostService } from '../../agents-providers/AgentChannelHostService';
import { trackerAgentChannelDraft } from '../../agents-providers/agent-channel-host-service/trackerAgentChannelDraft';
import type { TrackerNativeRuntimeOptions } from '../TrackerNativeRuntimeService.types';
import { TrackerOutgoingDraftService } from '../TrackerOutgoingDraftService';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';

/** Only the active Tracker hub owns the channel worker and the matching Send-card provider. */
export function composeAgentChannels(
	store: TrackerPersistenceService,
	options: TrackerNativeRuntimeOptions
) {
	if (options.role !== 'hub') return {};
	const config = options.hostEffectsHeld ? undefined : options.agentChannels;
	let channels: AgentChannelHostService | undefined;
	const service = new TrackerOutgoingDraftService(store, {
		now: options.now,
		provider: options.outgoingProvider,
		channelReplySender: config
			? (message, attempt) => channels!.reviewedSender()(message, attempt)
			: undefined
	});
	if (config) {
		const publishDraft = trackerAgentChannelDraft(service, config.itemForAgent);
		channels = new AgentChannelHostService({
			...config,
			environment: process.env.NODE_ENV === 'production' ? 'production' : config.environment,
			mock: process.env.HARNESS_AGENT_CHANNEL_MOCK,
			now: options.now ?? Date.now,
			repository: new AgentChannelRepository(store.database),
			live: () => ({ ...config.live(), publishDraft }),
			fixtures: () => ({ ...config.fixtures(), publishDraft })
		});
	}
	return { service, channels };
}
