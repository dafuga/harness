import type { TrackerWatchdogAlert } from './trackerHostWatchdog.types';

export interface EscalationSource {
	alert: TrackerWatchdogAlert;
	key: string;
	deadline: number;
}
