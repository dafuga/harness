// @harness-uid u_4rnjtzp6cn
import { randomUUID } from 'node:crypto';
import { awaitStartEvidence, trackerStartError } from './trackerStartError';
import { startReservedRun } from './trackerDispatchStart';
import { trackerHostFailureDiagnostic } from '../../adapters/projects-sessions/tracker-host-process-adapter/trackerHostDiagnostic';
import {
	automaticQueueHold,
	retryNeedsSlot,
	transferDeclinedRetry,
	transferHeldTrackerLaunch
} from './tracker-native-runtime-service/trackerQueueAdmission';
import type { TrackerDispatchRepository } from '../../repositories/projects-sessions/TrackerDispatchRepository';
import type { TrackerDispatchCandidate } from '../../repositories/projects-sessions/TrackerDispatchRepository.types';
import type {
	TrackerDispatcherService,
	TrackerDispatchEvent,
	TrackerLaunchIntent,
	TrackerDispatchResult,
	TrackerRunReceipt
} from '../agents-providers/TrackerDispatcherService';
import { ownsLaunch } from '../agents-providers/tracker-dispatcher-service/launchEligibility';
import { trackerFailureCause } from '../../utils/projects-sessions/trackerFailureCause';
import type { TrackerDispatchSchedulerOptions } from './TrackerDispatchSchedulerService.types';

export class TrackerDispatchQueue {
	/** Refusals are kept apart: during a hub outage only due work can take a local fleet slot. */
	private readonly refusedSlots = new Set<'due' | 'other'>();

	constructor(
		private readonly repository: TrackerDispatchRepository,
		private readonly dispatcher: TrackerDispatcherService,
		private readonly options: TrackerDispatchSchedulerOptions,
		private readonly waits: Map<string, { token: string; reason: string }>,
		private readonly priorWaits: Map<string, { token: string; reason: string }>
	) {}

	async retry(run: TrackerRunReceipt, signal: AbortSignal) {
		signal.throwIfAborted();
		const { item_id: id, auto_token: token } = run;
		const current = this.repository.readSnapshot(id).item;
		const needsSlot = retryNeedsSlot(current, run, policyNow(this.options));
		if (needsSlot && !(await this.automaticPermission(id, current!.launch!, signal, run)))
			return false;
		const refund = () => this.options.releaseAutomaticSlot?.(id, token);
		const decision = await withRefund(needsSlot, refund, () =>
			prepareQueuedRun(run, this.dispatcher, this.options, signal)
		);
		return this.release({ id, token, reservedSlot: needsSlot }, decision, signal);
	}

	async claim(candidate: TrackerDispatchCandidate, signal: AbortSignal): Promise<boolean> {
		signal.throwIfAborted();
		const { id, auto, launch_source, launch_target } = candidate;
		const source =
			launch_source === 'due' || launch_source === 'recovery' || launch_source === 'automatic'
				? launch_source
				: 'manual';
		if (auto) return this.claimIntent(id, { token: auto, source, target: launch_target }, signal);
		if (!this.options.scheduleDue || this.refusedSlots.has('due')) return false;
		const request = await this.dispatcher.request(id, { source: 'due', token: randomUUID() });
		signal.throwIfAborted();
		return request.status === 'requested' && this.claimIntent(id, request.intent, signal);
	}

	private async claimIntent(id: string, intent: TrackerLaunchIntent, signal: AbortSignal) {
		const { policy, grant } = this.options;
		if (policy && !ownsLaunch(intent, policy)) return false;
		const permission =
			intent.source === 'due' ? await grant?.(id, intent.token, signal) : undefined;
		signal.throwIfAborted();
		const denied = permission?.decision === 'denied';
		const needsSlot = !denied && intent.source !== 'manual';
		if (
			denied
				? this.transferHeldDue(id, intent)
				: needsSlot && !(await this.automaticPermission(id, intent, signal))
		)
			return false;
		signal.throwIfAborted();
		const refund = () => this.options.releaseAutomaticSlot?.(id, intent.token);
		const decision = await withRefund(needsSlot, refund, () =>
			this.dispatcher.claim(id, intent.token, permission)
		);
		return this.release({ id, token: intent.token, reservedSlot: needsSlot }, decision, signal);
	}

	private async automaticPermission(
		id: string,
		intent: TrackerLaunchIntent,
		signal: AbortSignal,
		queued?: TrackerRunReceipt
	) {
		const { policy, permitAutomatic } = this.options;
		if (!permitAutomatic) return true;
		const now = policyNow(this.options);
		const { item, runs, due } = this.repository.readSnapshot(id);
		const hold = automaticQueueHold(item, { policy, intent, now, queued, runs, due });
		if (hold) {
			const moved = transferHeldTrackerLaunch(this.repository, this.options, {
				item,
				intent,
				hold
			});
			this.waits.set(id, { token: intent.token, reason: moved ?? hold });
			return false;
		}
		if (await takeFleetSlot(this.refusedSlots, { id, intent }, this.options, signal)) return true;
		this.waits.set(id, {
			token: intent.token,
			reason: 'automatic launch waiting for a fleet slot'
		});
		return false;
	}

	private transferHeldDue(id: string, intent: TrackerLaunchIntent) {
		const item = this.repository.readSnapshot(id).item;
		const hold = automaticQueueHold(item, {
			policy: this.options.policy,
			intent,
			now: policyNow(this.options)
		});
		const moved =
			hold && transferHeldTrackerLaunch(this.repository, this.options, { item, intent, hold });
		if (moved) this.waits.set(id, { token: intent.token, reason: moved });
		return Boolean(moved);
	}

	private async release(
		{ id, token, reservedSlot }: { id: string; token: string; reservedSlot?: boolean },
		result: TrackerDispatchResult,
		signal: AbortSignal
	) {
		signal.throwIfAborted();
		if (result.status !== 'start' && reservedSlot) this.options.releaseAutomaticSlot?.(id, token);
		if (result.status === 'held' && !this.waits.has(id))
			this.waits.set(id, { token, reason: result.reason });
		if (result.status !== 'start') return false;
		this.priorWaits.delete(id);
		const { repository, options, waits, dispatcher } = this;
		return startFromRelease({ repository, options, waits, dispatcher, result, signal });
	}
}

async function startFromRelease({
	repository,
	options,
	waits,
	dispatcher,
	result,
	signal
}: {
	repository: TrackerDispatchRepository;
	options: TrackerDispatchSchedulerOptions;
	waits: Map<string, { token: string; reason: string }>;
	dispatcher: TrackerDispatcherService;
	result: Extract<TrackerDispatchResult, { status: 'start' }>;
	signal: AbortSignal;
}) {
	const { run } = result;
	let event: TrackerDispatchEvent | undefined;
	try {
		event = await startReservedRun(options.runner, result, signal);
	} catch (error) {
		// A dispatch timeout or abort must still leave its cause on the receipt;
		// otherwise expiry weeks later reports a bare 'expired before startup'.
		return awaitStartEvidence(
			{ waits, dispatcher },
			run,
			trackerStartError(
				trackerFailureCause(error),
				error instanceof Error ? trackerHostFailureDiagnostic(error) : undefined
			)
		);
	}
	signal.throwIfAborted();
	if (!event || (event.type === 'startup-failed' && event.pending))
		return awaitStartEvidence({ waits, dispatcher }, run, event);
	const observed = await dispatcher.record(run.item_id, run, event);
	if (observed.status === 'recorded')
		transferDeclinedRetry(repository, options, { run, event, observed });
	return event.type === 'session' && observed.status === 'recorded';
}

async function takeFleetSlot(
	refusedSlots: Set<'due' | 'other'>,
	{ id, intent }: { id: string; intent: TrackerLaunchIntent },
	{ permitAutomatic }: TrackerDispatchSchedulerOptions,
	signal: AbortSignal
) {
	const lane = intent.source === 'due' ? 'due' : 'other';
	if (
		!refusedSlots.has(lane) &&
		!(await permitAutomatic?.(id, intent.token, signal, intent.source))
	)
		refusedSlots.add(lane);
	signal.throwIfAborted();
	return !refusedSlots.has(lane);
}

function policyNow({ policy }: TrackerDispatchSchedulerOptions) {
	return (policy?.now ?? Date.now)();
}

function withRefund<T>(needsSlot: boolean, refund: () => void, work: () => Promise<T>) {
	return work().catch((error) => {
		if (needsSlot) refund();
		throw error;
	});
}

async function prepareQueuedRun(
	run: TrackerRunReceipt,
	dispatcher: TrackerDispatcherService,
	{ grant }: TrackerDispatchSchedulerOptions,
	signal: AbortSignal
) {
	const permission =
		run.launch_source === 'due' ? await grant?.(run.item_id, run.auto_token, signal) : undefined;
	signal.throwIfAborted();
	return dispatcher.prepare(run.item_id, run, permission);
}
