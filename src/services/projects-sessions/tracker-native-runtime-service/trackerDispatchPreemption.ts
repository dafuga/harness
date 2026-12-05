// @harness-uid u_r2ka6b4j2y
import type { TrackerDispatchRepository } from '../../../repositories/projects-sessions/TrackerDispatchRepository';
import type { TrackerDispatchCandidate } from '../../../repositories/projects-sessions/TrackerDispatchRepository.types';
import { trackerHomeProject } from '../../../utils/projects-sessions/trackerCpuBudget';
import { trackerResourceHoldPrefix } from '../../../utils/projects-sessions/trackerHostResourceHold';
import type {
	TrackerDispatcherService,
	TrackerRunReceipt
} from '../../agents-providers/TrackerDispatcherService';
import type { TrackerDispatchSchedulerOptions } from '../TrackerDispatchSchedulerService.types';
import type { TrackerDispatchFailures } from '../trackerDispatchFailures';
import { serveQueue } from '../trackerDispatchLanes';
import { TrackerDispatchQueue } from '../trackerDispatchQueue';
import { trackerHostCapacityHold } from './trackerHostAdmission';

export async function serveQueueWithPreemption(
	context: {
		repository: TrackerDispatchRepository;
		dispatcher: TrackerDispatcherService;
		options: TrackerDispatchSchedulerOptions;
		waits: Map<string, { token: string; reason: string }>;
		failures: TrackerDispatchFailures;
	},
	work: { candidates: TrackerDispatchCandidate[]; queued: TrackerRunReceipt[] },
	signal: AbortSignal
): Promise<void> {
	const queue = new TrackerDispatchQueue(
		context.repository,
		context.dispatcher,
		context.options,
		context.waits
	);
	const started = await serveQueue(queue, work, {
		failures: context.failures,
		waits: context.waits,
		signal
	});
	if (!started)
		await preemptForUrgent(
			{ repository: context.repository, queue, waits: context.waits, options: context.options },
			work,
			signal
		);
}

/**
 * When a host is full, preempt the lowest-priority eligible running item so an urgent item can
 * start immediately. Never preempts an item with a live hand-off or a Daniel ask.
 */
export async function preemptForUrgent(
	{
		repository,
		queue,
		waits,
		options
	}: {
		repository: TrackerDispatchRepository;
		queue: TrackerDispatchQueue;
		waits: Map<string, { token: string; reason: string }>;
		options: TrackerDispatchSchedulerOptions;
	},
	{
		candidates,
		queued
	}: { candidates: readonly TrackerDispatchCandidate[]; queued: readonly TrackerRunReceipt[] },
	signal: AbortSignal
): Promise<boolean> {
	if (!options.runner.stop) return false;
	const target = urgentCapacityTarget({ candidates, queued }, waits);
	if (!target) return false;
	const nonHarborOnly = /non-Harbor sessions running/i.test(target.reason);
	for (const victim of repository.runningForPreemption()) {
		signal.throwIfAborted();
		if (nonHarborOnly && isHomeProject(victim.item)) continue;
		const stopped = await options.runner.stop(victim.run, signal).catch(() => false);
		signal.throwIfAborted();
		if (!stopped || !repository.preemptRun(victim.run, target.id)) continue;
		waits.delete(target.id);
		return target.kind === 'candidate'
			? queue.claim(target.candidate, signal)
			: queue.retry(target.run, signal);
	}
	return false;
}

function isHomeProject(item: { project?: string | null; agent?: string | null }): boolean {
	return (item.project ?? item.agent)?.trim().toLowerCase() === trackerHomeProject;
}

function urgentCapacityTarget(
	{
		candidates,
		queued
	}: { candidates: readonly TrackerDispatchCandidate[]; queued: readonly TrackerRunReceipt[] },
	waits: ReadonlyMap<string, { token: string; reason: string }>
):
	| { kind: 'candidate'; id: string; reason: string; candidate: TrackerDispatchCandidate }
	| { kind: 'queued'; id: string; reason: string; run: TrackerRunReceipt }
	| undefined {
	for (const candidate of candidates) {
		if (candidate.priority !== 'urgent') continue;
		const wait = waits.get(candidate.id);
		if (wait && isCapacityHold(wait.reason))
			return { kind: 'candidate', id: candidate.id, reason: wait.reason, candidate };
	}
	for (const run of queued) {
		const wait = waits.get(run.item_id);
		if (!wait || !isCapacityHold(wait.reason)) continue;
		const urgent = candidates.find((c) => c.id === run.item_id)?.priority === 'urgent';
		if (urgent) return { kind: 'queued', id: run.item_id, reason: wait.reason, run };
	}
	return undefined;
}

function isCapacityHold(reason: string): boolean {
	return reason === trackerHostCapacityHold || reason.startsWith(trackerResourceHoldPrefix);
}
