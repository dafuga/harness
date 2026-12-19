// @harness-uid u_4rnjtzp6cn
import { randomUUID } from 'node:crypto';
import {
	awaitStartEvidence,
	launchCompletionInstructions,
	trackerStartError
} from './trackerStartError';
import {
	automaticQueueHold,
	refuseQueueHold,
	refuseStallRetroHold,
	transferDeclinedRetry,
	transferHeldTrackerLaunch
} from './tracker-native-runtime-service/trackerQueueAdmission';
import type { TrackerDispatchRepository } from '../../repositories/projects-sessions/TrackerDispatchRepository';
import type { TrackerDispatchCandidate } from '../../repositories/projects-sessions/TrackerDispatchRepository.types';
import type {
	TrackerDispatcherService,
	TrackerLaunchIntent,
	TrackerDispatchResult,
	TrackerDispatchSnapshot,
	TrackerRunReceipt
} from '../agents-providers/TrackerDispatcherService';
import {
	ownsLaunch,
	schedulingHold,
	startable
} from '../agents-providers/tracker-dispatcher-service/launchEligibility';
import { manualMapFallback } from '../agents-providers/tracker-dispatcher-service/runGiveUp';
import type {
	TrackerDispatchRunner,
	TrackerDispatchSchedulerOptions,
	TrackerReservedStart
} from './TrackerDispatchSchedulerService.types';

const hostStartTimeout = 60_000;

export class TrackerDispatchQueue {
	/** Refusals are kept apart: during a hub outage only due work can take a local fleet slot. */
	private readonly refusedSlots = new Set<'due' | 'other'>();

	constructor(
		private readonly repository: TrackerDispatchRepository,
		private readonly dispatcher: TrackerDispatcherService,
		private readonly options: TrackerDispatchSchedulerOptions,
		private readonly waits: Map<string, { token: string; reason: string }>
	) {}

	async retry(run: TrackerRunReceipt, signal: AbortSignal) {
		signal.throwIfAborted();
		const { item_id: id, auto_token: token } = run;
		const current = this.repository.readSnapshot(id).item;
		// Retire cancelled reservations even if the launch window is closed.
		if (
			current?.launch?.token === token &&
			startable(current) &&
			!manualMapFallback(run) &&
			!schedulingHold(current, policyNow(this.options)) &&
			!(await this.automaticPermission(id, current.launch, signal, run))
		)
			return false;
		const decision = await prepareQueuedRun(run, this.dispatcher, this.options, signal);
		return this.release({ id, token }, decision, signal);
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
		const allowed =
			permission?.decision === 'denied'
				? !this.transferHeldDue(id, intent)
				: intent.source === 'manual' || (await this.automaticPermission(id, intent, signal));
		if (!allowed) return false;
		signal.throwIfAborted();
		return this.release(
			{ id, token: intent.token },
			await this.dispatcher.claim(id, intent.token, permission),
			signal
		);
	}

	private async automaticPermission(
		id: string,
		intent: TrackerLaunchIntent,
		signal: AbortSignal,
		queued?: TrackerRunReceipt
	) {
		const { permitAutomatic } = this.options;
		const snapshot = this.repository.readSnapshot(id);
		const context = { waits: this.waits, repository: this.repository, options: this.options, id };
		const hold = automaticAdmissionHold(this.options, snapshot, intent, queued);
		if (hold && refuseQueueHold(context, snapshot, intent, hold)) return false;
		if (refuseStallRetroHold(context, snapshot, intent)) return false;
		if (!permitAutomatic) return true;
		if (await takeFleetSlot(this.refusedSlots, { id, intent }, this.options, signal)) return true;
		this.waits.set(id, {
			token: intent.token,
			reason: 'automatic launch waiting for a fleet slot'
		});
		return false;
	}

	private transferHeldDue(id: string, intent: TrackerLaunchIntent) {
		const item = this.repository.readSnapshot(id).item;
		const { policy } = this.options;
		const hold = automaticQueueHold(item, { policy, intent, now: policyNow(this.options) });
		const moved =
			hold && transferHeldTrackerLaunch(this.repository, this.options, { item, intent, hold });
		if (moved) this.waits.set(id, { token: intent.token, reason: moved });
		return Boolean(moved);
	}

	private async release(
		{ id, token }: { id: string; token: string },
		result: TrackerDispatchResult,
		signal: AbortSignal
	) {
		signal.throwIfAborted();
		if (result.status === 'held' && !this.waits.has(id))
			this.waits.set(id, { token, reason: result.reason });
		if (result.status !== 'start') return false;
		const { run } = result;
		const event = await startReservedRun(this.options.runner, result, signal);
		signal.throwIfAborted();
		if (!event || (event.type === 'startup-failed' && event.pending))
			return awaitStartEvidence({ waits: this.waits, dispatcher: this.dispatcher }, run, event);
		const observed = await this.dispatcher.record(run.item_id, run, event);
		if (observed.status === 'recorded')
			transferDeclinedRetry(this.repository, this.options, { run, event, observed });
		return event.type === 'session' && observed.status === 'recorded';
	}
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

function automaticAdmissionHold(
	options: TrackerDispatchSchedulerOptions,
	snapshot: TrackerDispatchSnapshot,
	intent: TrackerLaunchIntent,
	queued?: TrackerRunReceipt
): string | null {
	if (!options.permitAutomatic) return null;
	return automaticQueueHold(snapshot.item, {
		policy: options.policy,
		intent,
		now: policyNow(options),
		queued,
		runs: snapshot.runs,
		due: snapshot.due
	});
}

function policyNow({ policy }: TrackerDispatchSchedulerOptions) {
	return (policy?.now ?? Date.now)();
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

async function startReservedRun(
	runner: TrackerDispatchRunner,
	reservation: TrackerReservedStart,
	signal: AbortSignal
) {
	signal.throwIfAborted();
	const deadline = new AbortController();
	let timer: ReturnType<typeof setTimeout> | undefined;
	try {
		const expired = new Promise<ReturnType<typeof trackerStartError>>((resolve) => {
			timer = setTimeout(() => {
				resolve(trackerStartError('Tracker host startup timed out'));
				deadline.abort();
			}, hostStartTimeout);
		});
		// Keep the reservation eligible for adoption if the host publishes evidence after timeout.
		return await Promise.race([
			runner.start(
				reservation,
				AbortSignal.any([signal, deadline.signal]),
				launchCompletionInstructions(reservation.run.item_id)
			),
			expired
		]);
	} catch (error) {
		// The host might have started the session before losing its reply.
		return trackerStartError(error instanceof Error ? error.message : String(error));
	} finally {
		clearTimeout(timer);
		signal.throwIfAborted();
	}
}
