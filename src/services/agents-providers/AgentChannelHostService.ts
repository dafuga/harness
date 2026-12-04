// @harness-uid u_jxje5qp724
import type {
	PlatformEvent,
	PlatformSendResult
} from '../../core/agents-providers/platformAdapter.types';
import { redactSecrets } from '../../utils/agents-providers/redactSecrets';
import type { ClaimedAgentChannelTurn } from '../../repositories/agents-providers/AgentChannelRepository.types';
import type { AgentChannelReply, AgentChannelSource } from './AgentChannelService.types';
import type {
	AgentChannelHostOptions,
	AgentChannelHostPorts
} from './AgentChannelHostService.types';
import { AgentChannelService } from './AgentChannelService';
import { runAgentChannelWorkers } from './agent-channel-host-service/runAgentChannelWorkers';
import { sendTrackerAgentChannelDraft } from './agent-channel-host-service/trackerAgentChannelDraft';
import { draftId, replyMessage } from './agent-channel-host-service/agentChannelReply';
import { AgentChannelLeaseExpiredError } from './AgentChannelLeaseExpiredError';

const leaseMs = 60_000;
const retryMs = 30_000;

export class AgentChannelHostService {
	readonly mock: boolean;
	private readonly ports: AgentChannelHostPorts;

	constructor(private readonly options: AgentChannelHostOptions) {
		this.mock = options.mock === '1';
		if (this.mock && options.environment === 'production')
			throw new TypeError('Agent chat mock mode is unavailable in production');
		this.ports = this.mock ? options.fixtures() : options.live();
		if (this.mock) options.log('MOCK agent channels');
	}

	run(signal: AbortSignal): Promise<void> {
		const sources = [
			...new Map(
				this.ports.sources.map(
					(source) => [JSON.stringify([source.platform, source.installationId]), source] as const
				)
			).values()
		];
		return runAgentChannelWorkers(signal, this.options.log, [
			(lifetime) => this.processNext(lifetime),
			...sources.map((source) => (lifetime: AbortSignal) => this.subscribe(source, lifetime))
		]);
	}

	reviewedSender() {
		return sendTrackerAgentChannelDraft({
			adapter: (source) => this.ports.adapter(source),
			findBinding: this.options.findBinding
		});
	}

	subscribe(source: AgentChannelSource, signal: AbortSignal): Promise<void> {
		const match = this.ports.sources.find(
			(value) =>
				value.platform === source.platform && value.installationId === source.installationId
		);
		if (!match) throw new TypeError('Agent channel installation unavailable');
		return this.ports.adapter(match).subscribe((event) => this.receive(match, event), signal);
	}

	private async receive(source: AgentChannelSource, event: PlatformEvent): Promise<void> {
		await this.service().receive(source, event);
	}

	async processNext(signal: AbortSignal): Promise<boolean> {
		signal.throwIfAborted();
		const { now, repository } = this.options;
		const job = repository.claim(now(), leaseMs);
		if (!job) return false;
		try {
			const budget = AbortSignal.any([signal, AbortSignal.timeout(leaseMs / 2)]);
			const outcome = await this.service(job).run(job.turn, budget);
			if (outcome === 'held') repository.wait(job, now() + retryMs);
			else repository.finish(job, outcome);
		} catch {
			repository.wait(job, now() + retryMs);
			this.options.log('Agent channel turn deferred');
		}
		return true;
	}

	private service(job?: ClaimedAgentChannelTurn): AgentChannelService {
		const { findBinding, now, repository } = this.options;
		return new AgentChannelService({
			findBinding,
			now,
			enqueue: async (turn) => repository.enqueue(turn, now()),
			answer: async (_turn, signal) => this.answer(requireClaim(job), signal),
			draft: async (reply) => this.ports.publishDraft({ ...reply, draftId: draftId(reply.id) }),
			autoReply: async (reply) => this.deliver(requireClaim(job), reply)
		});
	}

	private async answer(job: ClaimedAgentChannelTurn, signal: AbortSignal): Promise<string> {
		if (job.answer !== null) return job.answer;
		const answer = redactSecrets(await this.ports.answer(job.turn, signal))
			.trim()
			.slice(0, 3500);
		signal.throwIfAborted();
		if (!this.options.repository.saveAnswer(job, answer))
			throw new AgentChannelLeaseExpiredError('Agent channel lease expired');
		return answer;
	}

	private async deliver(job: ClaimedAgentChannelTurn, reply: AgentChannelReply): Promise<void> {
		const { repository } = this.options;
		if (!repository.reserveAuto(job)) return;
		try {
			const result = await this.ports.adapter(job.turn).send(replyMessage(reply));
			repository.finishAuto(job, deliveryOutcome(result));
		} catch {
			repository.finishAuto(job, 'unconfirmed');
		}
	}
}

function requireClaim(job: ClaimedAgentChannelTurn | undefined): ClaimedAgentChannelTurn {
	if (!job) throw new TypeError('Agent channel turn requires a claim');
	return job;
}

function deliveryOutcome(result: PlatformSendResult) {
	if (result.status === 'sent') return 'sent';
	return result.status === 'unknown' ? 'unconfirmed' : 'failed';
}

export type * from './AgentChannelHostService.types';
