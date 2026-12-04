// @harness-uid u_cyppg6fotj
import { readFile } from 'node:fs/promises';
import { availableParallelism, loadavg } from 'node:os';
import { runTrackerHostCommand } from '../../../adapters/projects-sessions/tracker-host-process-adapter/trackerHostCommand';
import { readTrackerMetricsCommand } from '../../../adapters/projects-sessions/tracker-machine-sampler-adapter/readTrackerMemory';
import type { ProcessFacts } from '../../../utils/agents-providers/agentLiveness';
import type { HostAdmissionSample } from '../resource-queue-service/HostConcurrencyRepository.types';
import {
	linuxAdmissionMemory,
	macAdmissionCommands,
	macAdmissionMemory,
	unreadAdmissionMemory
} from './hostAdmissionMemory';

const unknownProcess: ProcessFacts = { exists: undefined, startedAt: null };

/**
 * Admission inputs for a long-running server. Bun runs its event loop inside a synchronous process
 * call, so the server reads the host and its worker owners ahead of time without blocking, and
 * admission then answers from the last reading.
 */
export class HostAdmissionReadings {
	private latest: HostAdmissionSample = { ...cpuReading(), ...unreadAdmissionMemory() };
	private owners = new Map<number, ProcessFacts>();

	readonly sample = (): HostAdmissionSample => this.latest;

	/** An owner this reading has not asked about is never claimed gone. */
	readonly identity = {
		find: (pid: number): ProcessFacts => this.owners.get(pid) ?? unknownProcess
	};

	async refresh(ownerPids: readonly number[]): Promise<void> {
		const [memory, facts] = await Promise.all([
			readAdmissionMemory(),
			Promise.all(ownerPids.map(readProcessFacts))
		]);
		this.latest = { ...cpuReading(), ...memory };
		this.owners = new Map(ownerPids.map((pid, index) => [pid, facts[index]]));
	}
}

function cpuReading() {
	return { cores: availableParallelism(), load: loadavg()[0] };
}

async function readAdmissionMemory() {
	try {
		if (process.platform === 'linux')
			return linuxAdmissionMemory(await readFile('/proc/meminfo', 'utf8'));
		if (process.platform !== 'darwin') return unreadAdmissionMemory();
		const read = (key: keyof typeof macAdmissionCommands) =>
			readTrackerMetricsCommand(...macAdmissionCommands[key]);
		const [vmStat, pressureFree, pressureLevel, swapUsage] = await Promise.all([
			read('vmStat'),
			read('pressureFree'),
			read('pressureLevel'),
			read('swapUsage')
		]);
		// A command that failed reads empty; like a failed blocking reading, it holds new starts.
		if (![vmStat, pressureFree, pressureLevel, swapUsage].every(Boolean))
			return unreadAdmissionMemory();
		return macAdmissionMemory({ vmStat, pressureFree, pressureLevel, swapUsage });
	} catch {
		return unreadAdmissionMemory();
	}
}

/** Asks ps in the C locale and local time zone, matching how worker owners record their start. */
async function readProcessFacts(pid: number): Promise<ProcessFacts> {
	const TZ = process.env.TZ ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
	try {
		const { code, stdout } = await runTrackerHostCommand(
			'/bin/ps',
			['-o', 'lstart=', '-p', String(pid)],
			AbortSignal.timeout(3000),
			{ environment: { LC_ALL: 'C', ...(TZ && { TZ }) }, maxBuffer: 128_000 }
		);
		if (code !== 0) return { exists: code === 1 ? false : undefined, startedAt: null };
		const started = stdout.trim();
		return { exists: started !== '', startedAt: started || null };
	} catch {
		return unknownProcess;
	}
}
