// @harness-uid u_bl6xl2h4a3
import type {
	TrackerDispatchItem,
	TrackerLaunchIntent
} from '../../agents-providers/TrackerDispatcherService.types';
import type { z } from 'zod';
import type { TrackerNativeRuntimeOptions } from '../TrackerNativeRuntimeService.types';
import { trackerMachineSample, type trackerRunnerSample } from './nativeTrackerLinks';
import { trackerTaskNeedsMuseKey } from '../../../utils/projects-sessions/trackerMuseKey';
import {
	trackerTaskNeedsDockerDaemon,
	trackerTaskNeedsWorkflowPush
} from './trackerWorkerCapabilities';
import {
	explicitGithubRepoInItem,
	workflowPushCapacityAuthorized
} from './trackerWorkflowPushGuard';

export function adapterFailover(options: TrackerNativeRuntimeOptions, now: () => number) {
	const machines = options.syncResponder?.machines;
	const thresholds = options.hostEffects?.adapter?.dueDisk;
	return (item: TrackerDispatchItem, intent: TrackerLaunchIntent) => {
		if (!machines || !delegatableAdapterItem(item, intent)) return undefined;
		const project = (item.project ?? item.agent)?.toLowerCase();
		if (!project) return undefined;
		const requiresMuseKey = trackerTaskNeedsMuseKey(item);
		const requiresDockerDaemon = trackerTaskNeedsDockerDaemon(item);
		const requiresWorkflowPush = trackerTaskNeedsWorkflowPush(item);
		const workflowRepo = explicitGithubRepoInItem(item);

		return machines
			.latestSamples()
			.map((sample) => trackerMachineSample.safeParse(sample).data)
			.find(
				(host) =>
					host &&
					currentAdapterHost(host, options.node, now()) &&
					adapterCapabilitiesFit(host, {
						project,
						requiresMuseKey,
						requiresDockerDaemon,
						requiresWorkflowPush,
						workflowRepo
					}) &&
					adapterDiskFits(host.runner.capacity, project, thresholds)
			)?.node;
	};
}

function adapterCapabilitiesFit(
	host: NonNullable<ReturnType<typeof trackerMachineSample.safeParse>['data']>,
	req: {
		project: string;
		requiresMuseKey: boolean;
		requiresDockerDaemon: boolean;
		requiresWorkflowPush: boolean;
		workflowRepo?: string;
	}
): boolean {
	const capabilities = host.runner.capacity?.capabilities;
	return (
		(!req.requiresMuseKey || capabilities?.museKey === true) &&
		(!req.requiresDockerDaemon || capabilities?.dockerDaemon === true) &&
		workflowPushCapacityAuthorized(host.runner.capacity, req)
	);
}

function currentAdapterHost(
	host: NonNullable<ReturnType<typeof trackerMachineSample.safeParse>['data']>,
	local: string,
	now: number
) {
	const runner = host.runner;
	return (
		host.node !== local &&
		runner.automatic_enabled === true &&
		runner.enabled &&
		!runner.last_error &&
		runner.last_tick_at &&
		Math.abs(now - Date.parse(runner.last_tick_at)) <= 120_000 &&
		Math.abs(now - Date.parse(host.at)) <= 120_000
	);
}

function adapterDiskFits(
	capacity: z.infer<typeof trackerRunnerSample>['capacity'],
	project: string,
	thresholds?: { freeGB: number; freePct: number }
) {
	if (!capacity?.freeSlots) return false;
	const disk = capacity.projects[project];
	return Boolean(
		disk &&
		(!thresholds || (disk.freeGB >= thresholds.freeGB && disk.freePct >= thresholds.freePct))
	);
}

function delegatableAdapterItem(item: TrackerDispatchItem, intent: TrackerLaunchIntent) {
	// The verified cross-host tester lane uses Codex. Keep MB2's Claude placement held.
	return (
		item.adapterDueOwner &&
		!item.sensitive &&
		intent.source === 'due' &&
		intent.scheduledPick?.rung.cli === 'codex'
	);
}
