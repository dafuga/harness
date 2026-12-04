// @harness-uid u_exv22l5zbg
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { availableParallelism, loadavg } from 'node:os';
import type { HostAdmissionSample } from '../resource-queue-service/HostConcurrencyRepository.types';
import {
	linuxAdmissionMemory,
	macAdmissionCommands,
	macAdmissionMemory,
	unreadAdmissionMemory
} from './hostAdmissionMemory';

/** Blocking reading for a worker process; the Tracker hub reads through HostAdmissionReadings. */
export function sampleHostAdmission(): HostAdmissionSample {
	const cpu = { cores: availableParallelism(), load: loadavg()[0] };
	try {
		if (process.platform === 'darwin') return { ...cpu, ...macAdmissionMemory(macReadings()) };
		if (process.platform === 'linux')
			return { ...cpu, ...linuxAdmissionMemory(readFileSync('/proc/meminfo', 'utf8')) };
	} catch {
		// Failed probes leave the existing workload running and hold new starts.
	}
	return { ...cpu, ...unreadAdmissionMemory() };
}

function macReadings() {
	const read = ([program, args]: [string, string[]]) =>
		execFileSync(program, args, {
			encoding: 'utf8',
			stdio: ['ignore', 'pipe', 'ignore'],
			timeout: 1500
		});
	return {
		vmStat: read(macAdmissionCommands.vmStat),
		pressureFree: read(macAdmissionCommands.pressureFree),
		pressureLevel: read(macAdmissionCommands.pressureLevel),
		swapUsage: read(macAdmissionCommands.swapUsage)
	};
}
