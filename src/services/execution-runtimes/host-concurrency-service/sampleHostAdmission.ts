// @harness-uid u_exv22l5zbg
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { availableParallelism, loadavg, totalmem } from 'node:os';
import {
	parseTrackerMeminfo,
	parseTrackerMemoryPressure,
	parseTrackerPressureFree,
	parseTrackerSwapUsage,
	parseTrackerVmStat
} from '../../../adapters/projects-sessions/tracker-machine-sampler-adapter/trackerMemoryParsers';
import type { HostAdmissionSample } from '../resource-queue-service/HostConcurrencyRepository.types';

const mib = 1024 ** 2;

export function sampleHostAdmission(): HostAdmissionSample {
	const cpu = { cores: availableParallelism(), load: loadavg()[0] };
	try {
		if (process.platform === 'darwin') return { ...cpu, ...macAdmissionMemory() };
		if (process.platform === 'linux') {
			const memory = parseTrackerMeminfo(readFileSync('/proc/meminfo', 'utf8'));
			return {
				...cpu,
				totalMB: memory.total / mib,
				availableMB: memory.available / mib,
				pressure: memory.total > 0 ? 'normal' : 'unknown',
				swapMB: memory.total > 0 ? memory.swapUsed / mib : null
			};
		}
	} catch {
		// Failed probes leave the existing workload running and hold new starts.
	}
	return { ...cpu, totalMB: totalmem() / mib, availableMB: 0, pressure: 'unknown', swapMB: null };
}

function macAdmissionMemory() {
	const totalMB = totalmem() / mib;
	const pages = parseTrackerVmStat(readMetric('/usr/bin/vm_stat', [])) / mib;
	const free = parseTrackerPressureFree(readMetric('/usr/bin/memory_pressure', ['-Q']));
	const pressure = parseTrackerMemoryPressure(
		readMetric('/usr/sbin/sysctl', ['-n', 'kern.memorystatus_vm_pressure_level'])
	);
	const rawSwap = readMetric('/usr/sbin/sysctl', ['-n', 'vm.swapusage']);
	return {
		totalMB,
		availableMB: Math.min(pages, (totalMB * (free ?? 0)) / 100),
		pressure: pressure ?? 'unknown',
		swapMB: /\bused = [\d.]+[KMG]/.test(rawSwap)
			? parseTrackerSwapUsage(rawSwap).swapUsed / mib
			: null
	};
}

function readMetric(program: string, args: string[]) {
	return execFileSync(program, args, {
		encoding: 'utf8',
		stdio: ['ignore', 'pipe', 'ignore'],
		timeout: 1500
	});
}
