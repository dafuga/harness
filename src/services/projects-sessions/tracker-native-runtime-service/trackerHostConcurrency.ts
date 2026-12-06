// @harness-uid u_bl6xl2h4a3
import { availableParallelism, loadavg, totalmem } from 'node:os';
import { readTrackerMemory } from '../../../adapters/projects-sessions/tracker-machine-sampler-adapter/readTrackerMemory';
import { runTrackerHostCommand } from '../../../adapters/projects-sessions/tracker-host-process-adapter/trackerHostCommand';
import { resourceHome } from '../../../utils/execution-runtimes/resourceConfig';
import type { TrackerResourceSample } from '../../../utils/projects-sessions/trackerMachine.types';
import {
	hostAdmissionInterval,
	readHostAdmission
} from '../../execution-runtimes/host-concurrency-service/hostAdmission';
import { HostConcurrencyRepository } from '../../execution-runtimes/resource-queue-service/HostConcurrencyRepository';
import type { HostAdmissionSample } from '../../execution-runtimes/resource-queue-service/HostConcurrencyRepository.types';
import type {
	HostAdmissionReading,
	HostLauncherDecision,
	TrackerHostConcurrency
} from './trackerHostConcurrency.types';

export type { TrackerHostConcurrency } from './trackerHostConcurrency.types';

const presenceTimeout = 120_000;
const mib = 1024 ** 2;

/** Async host concurrency coordinator for TrackerServe so the hub never runs sync child processes. */
export function trackerHostConcurrency(
	home: string = resourceHome(),
	now: () => number = Date.now
): TrackerHostConcurrency {
	const repository = new HostConcurrencyRepository(home);
	let latest: HostAdmissionSample = fallbackSample();

	async function refresh(count: number): Promise<HostAdmissionReading> {
		latest = await sampleAsync();
		return updateWithPruned(repository, now(), () => latest, count);
	}

	async function readStatus(resourceSample?: TrackerResourceSample): Promise<HostAdmissionReading> {
		const sample = resourceSample ? sampleFromTracker(resourceSample) : await sampleAsync();
		latest = sample;
		return updateWithPruned(repository, now(), () => sample);
	}

	function launcher(count: number, reserve = false): HostLauncherDecision {
		return launchWithCached(repository, now(), () => latest, { count, reserve });
	}

	return {
		refresh,
		readStatus,
		launcher,
		intervalMs: hostAdmissionInterval,
		close: () => repository.close()
	};
}

async function updateWithPruned(
	repository: HostConcurrencyRepository,
	at: number,
	sample: () => HostAdmissionSample,
	count?: number
): Promise<HostAdmissionReading> {
	const expired = repository.update((state) => {
		if (count !== undefined) state.launcher = { count, at };
		return Object.entries(state.modules)
			.filter(([, owner]) => at - owner.at > presenceTimeout)
			.map(([id, owner]) => ({ id, ...owner }));
	});
	const dead = await goneModules(expired);
	return repository.update((state) => {
		if (state.launcher && at - state.launcher.at > presenceTimeout) delete state.launcher;
		for (const id of dead) delete state.modules[id];
		if (count !== undefined) state.launcher = { count, at };
		return readHostAdmission(state, at, sample);
	});
}

function launchWithCached(
	repository: HostConcurrencyRepository,
	at: number,
	sample: () => HostAdmissionSample,
	{ count, reserve }: { count: number; reserve: boolean }
): HostLauncherDecision {
	return repository.update((state) => {
		if (state.launcher && at - state.launcher.at > presenceTimeout) delete state.launcher;
		state.launcher = { count, at };
		const capacity = readHostAdmission(state, at, sample);
		const admitted = reserve && capacity.freeSlots > 0;
		if (admitted) state.lastAdmission = at;
		return { ...capacity, freeSlots: admitted ? 0 : capacity.freeSlots, admitted };
	});
}

async function goneModules(entries: Array<{ id: string; pid: number; startedAt: string }>) {
	const dead = new Set<string>();
	await Promise.all(
		entries.map(async ({ id, pid, startedAt }) => {
			if (await moduleGone(pid, startedAt)) dead.add(id);
		})
	);
	return dead;
}

async function moduleGone(pid: number, expectedStart: string): Promise<boolean> {
	try {
		const result = await runTrackerHostCommand(
			'/bin/ps',
			['-o', 'lstart=', '-p', String(pid)],
			AbortSignal.timeout(3000),
			{ environment: { LC_ALL: 'C' }, maxBuffer: 128_000 }
		);
		if (result.code !== 0) return result.code === 1;
		const started = result.stdout.trim();
		return started.length > 0 && started !== expectedStart;
	} catch {
		return false;
	}
}

async function sampleAsync(): Promise<HostAdmissionSample> {
	try {
		return sampleFromTracker({
			cores: availableParallelism(),
			load: loadavg(),
			...(await readTrackerMemory())
		});
	} catch {
		return fallbackSample();
	}
}

function sampleFromTracker({
	cores,
	load,
	ram,
	swap
}: Pick<TrackerResourceSample, 'cores' | 'load' | 'ram' | 'swap'>): HostAdmissionSample {
	const availableMB =
		ram.pressure_free_pct !== undefined
			? Math.min(ram.available_mb, (ram.total_mb * ram.pressure_free_pct) / 100)
			: ram.available_mb;
	const pressure = ram.pressure ?? (process.platform === 'darwin' ? 'unknown' : 'normal');
	return {
		cores,
		load: load[0] ?? 0,
		totalMB: ram.total_mb,
		availableMB,
		pressure,
		swapMB: swap.used_mb
	};
}

function fallbackSample(): HostAdmissionSample {
	return {
		cores: availableParallelism(),
		load: loadavg()[0],
		totalMB: totalmem() / mib,
		availableMB: 0,
		pressure: 'unknown',
		swapMB: null
	};
}
