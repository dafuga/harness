// @harness-uid u_exv22l5zbg
import type { HostAdmissionSample } from '../resource-queue-service/HostConcurrencyRepository.types';

/** Memory fields of a host admission sample, without the CPU readings. */
export type AdmissionMemory = Omit<HostAdmissionSample, 'cores' | 'load'>;

/** One macOS memory command whose output feeds host admission. */
export type MacReading = 'vmStat' | 'pressureFree' | 'pressureLevel' | 'swapUsage';
