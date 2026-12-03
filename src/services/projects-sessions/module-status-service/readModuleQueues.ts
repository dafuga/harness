// @harness-uid u_kq4z6xxemd
import { ModuleTaskRepository } from '../../../repositories/agents-providers/ModuleTaskRepository';
import type { ModuleTask } from '../../../repositories/agents-providers/ModuleTaskRepository.types';
import { GitAdapter } from '../../../adapters/git-source-history/GitAdapter';
import type {
	ModulePlan,
	ModuleQueueProgress,
	ModuleSource,
	Queue,
	RecentBuilds
} from './moduleStatus.types';

export async function readModuleQueues(
	source: ModuleSource & { root: string },
	plan: ModulePlan,
	now: number,
	main: string
) {
	const readings = await Promise.allSettled(
		[...new Set([source.root, ...(source.queues ?? [])])].map((spec, index) =>
			readQueue(spec, index === 0)
		)
	);
	const queues = readings.flatMap((reading) =>
		reading.status === 'fulfilled' && reading.value ? [reading.value] : []
	);
	const progress = emptyProgress(
		queues,
		readings.filter((reading) => reading.status === 'rejected').length
	);
	const evidence = collectQueueProgress(queues, plan, now, progress);
	if (evidence.length) {
		const ancestry = new Set(
			(await new GitAdapter(source.root).run(['rev-list', main])).split('\n')
		);
		for (const { commit, id } of evidence) if (ancestry.has(commit)) progress.landed.add(id);
	}
	return progress;
}

function collectQueueProgress(
	queues: Queue[],
	plan: ModulePlan,
	now: number,
	progress: ModuleQueueProgress
) {
	const state = { recent: new Map() as RecentBuilds, tasks: new Map<string, string>() };
	const seen = new Set<string>();
	const evidence: Array<{ commit: string; id: string }> = [];
	// Newer commits win for a task observed in multiple replicated queues.
	queues.sort(
		(a, b) => b.at.localeCompare(a.at) || Number(Boolean(b.device)) - Number(Boolean(a.device))
	);
	for (const { tasks, device } of queues) {
		for (const task of tasks) {
			const id = plan.total.has(task.module.id)
				? task.module.id
				: plan.aliases?.get(task.module.id);
			if (!id) {
				if (!seen.has(task.id)) {
					seen.add(task.id);
					progress.unmatched++;
				}
				continue;
			}
			if (seen.has(task.id)) {
				preserveDeviceRate(state, { id, device }, task);
				continue;
			}
			seen.add(task.id);
			recordTask(progress, id, task);
			const commit = acceptedEvidence(task);
			if (commit) evidence.push({ commit, id });
			recordRecentBuild(state, { id, device }, task, now);
		}
	}
	progress.lastHour = deviceRates(queues, state.recent);
	return evidence;
}

function preserveDeviceRate(
	state: { recent: RecentBuilds; tasks: Map<string, string> },
	{ id, device }: { id: string; device: string | null },
	task: ModuleTask
) {
	if (!device || state.tasks.get(id) !== task.id || !successfulTask(task)) return;
	const entry = state.recent.get(id);
	if (entry?.device === null) entry.device = device;
}

function acceptedEvidence(task: ModuleTask) {
	if (task.status !== 'accepted') return undefined;
	return task.reviews.find((review) => review.verdict === 'accepted')?.evidence?.commit;
}

function recordRecentBuild(
	state: { recent: RecentBuilds; tasks: Map<string, string> },
	{ id, device }: { id: string; device: string | null },
	task: ModuleTask,
	now: number
) {
	const finishedAt = task.result?.finishedAt;
	if (!finishedAt || !successfulTask(task)) return;
	const at = Date.parse(finishedAt);
	if (at > now - 3_600_000 && at <= now && at > (state.recent.get(id)?.at ?? 0)) {
		state.recent.set(id, { device, at });
		state.tasks.set(id, task.id);
	}
}

function emptyProgress(queues: Queue[], unavailable: number): ModuleQueueProgress {
	return {
		revisions: [...new Set(queues.map(({ commit }) => commit))].sort(),
		unavailable,
		unmatched: 0,
		written: new Set(),
		landed: new Set(),
		built: new Set(),
		failed: new Set(),
		queued: new Set(),
		running: new Set(),
		lastHour: []
	};
}

async function readQueue(spec: string, optional: boolean): Promise<Queue | null> {
	const labeled = /^([\w.-]{1,80})=(.+)$/.exec(spec);
	const root = labeled?.[2] ?? spec;
	const git = new GitAdapter(root);
	if (!(await git.attempt(['rev-parse', '--git-dir'])))
		throw new Error('Module queue repository unavailable');
	const { commit, data } = await new ModuleTaskRepository(root).read();
	if (!commit) {
		if (optional) return null;
		throw new Error('No committed module queue found');
	}
	const at = await git.run(['show', '-s', '--format=%cI', commit]);
	return {
		commit,
		at: new Date(at).toISOString(),
		device: labeled?.[1] ?? null,
		tasks: data.tasks
	};
}

function successfulTask(task: ModuleTask) {
	return (
		task.status === 'accepted' ||
		(task.status === 'review' && Boolean(task.result && !task.result.error))
	);
}

function recordTask(progress: ModuleQueueProgress, id: string, task: ModuleTask) {
	progress.written.add(id);
	if (successfulTask(task)) progress.built.add(id);
	if (task.status === 'failed') progress.failed.add(id);
	if (task.status === 'queued') progress.queued.add(id);
	if (task.status === 'running') progress.running.add(id);
}

function deviceRates(queues: Queue[], recent: RecentBuilds) {
	const counts = new Map<string | null, number>();
	for (const { device } of queues) if (device) counts.set(device, 0);
	for (const { device } of recent.values()) counts.set(device, (counts.get(device) ?? 0) + 1);
	return [...counts]
		.map(([device, built]) => ({ device, built }))
		.sort((a, b) => (a.device ?? '~').localeCompare(b.device ?? '~'));
}
