// @harness-uid u_bl6xl2h4a3
import type { readHostAdmission } from '../../execution-runtimes/host-concurrency-service/hostAdmission';
import type { TrackerResourceSample } from '../../../utils/projects-sessions/trackerMachine.types';

export type HostAdmissionReading = ReturnType<typeof readHostAdmission>;

export interface HostLauncherDecision extends HostAdmissionReading {
	admitted: boolean;
}

export interface TrackerHostConcurrency {
	refresh(count: number): Promise<HostAdmissionReading>;
	readStatus(resourceSample?: TrackerResourceSample): Promise<HostAdmissionReading>;
	launcher(count: number, reserve?: boolean): HostLauncherDecision;
	intervalMs: number;
	close(): void;
}
