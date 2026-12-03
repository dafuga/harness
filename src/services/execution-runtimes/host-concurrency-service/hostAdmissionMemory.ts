// @harness-uid u_exv22l5zbg
import { totalmem } from 'node:os';
import {
	parseTrackerMeminfo,
	parseTrackerMemoryPressure,
	parseTrackerPressureFree,
	parseTrackerSwapUsage,
	parseTrackerVmStat
} from '../../../adapters/projects-sessions/tracker-machine-sampler-adapter/trackerMemoryParsers';
import type { HostAdmissionSample } from '../resource-queue-service/HostConcurrencyRepository.types';

type AdmissionMemory = Omit<HostAdmissionSample, 'cores' | 'load'>;
type MacReading = 'vmStat' | 'pressureFree' | 'pressureLevel' | 'swapUsage';

const mib = 1024 ** 2;

/** The macOS commands whose output decides memory admission, read the same way by every caller. */
export const macAdmissionCommands: Record<MacReading, [string, string[]]> = {
	vmStat: ['/usr/bin/vm_stat', []],
	pressureFree: ['/usr/bin/memory_pressure', ['-Q']],
	pressureLevel: ['/usr/sbin/sysctl', ['-n', 'kern.memorystatus_vm_pressure_level']],
	swapUsage: ['/usr/sbin/sysctl', ['-n', 'vm.swapusage']]
};

export function macAdmissionMemory(readings: Record<MacReading, string>): AdmissionMemory {
	const totalMB = totalmem() / mib;
	const pages = parseTrackerVmStat(readings.vmStat) / mib;
	const free = parseTrackerPressureFree(readings.pressureFree);
	const pressure = parseTrackerMemoryPressure(readings.pressureLevel);
	return {
		totalMB,
		availableMB: Math.min(pages, (totalMB * (free ?? 0)) / 100),
		pressure: pressure ?? 'unknown',
		swapMB: /\bused = [\d.]+[KMG]/.test(readings.swapUsage)
			? parseTrackerSwapUsage(readings.swapUsage).swapUsed / mib
			: null
	};
}

export function linuxAdmissionMemory(meminfo: string): AdmissionMemory {
	const memory = parseTrackerMeminfo(meminfo);
	return {
		totalMB: memory.total / mib,
		availableMB: memory.available / mib,
		pressure: memory.total > 0 ? 'normal' : 'unknown',
		swapMB: memory.total > 0 ? memory.swapUsed / mib : null
	};
}

/** A reading that failed or has not arrived holds new starts and leaves running work alone. */
export function unreadAdmissionMemory(): AdmissionMemory {
	return { totalMB: totalmem() / mib, availableMB: 0, pressure: 'unknown', swapMB: null };
}
