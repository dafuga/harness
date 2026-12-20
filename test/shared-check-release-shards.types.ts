import type { CheckObservation, SharedCheck } from '../scripts/shared-checks/sharedCheck.types';

export interface Scenario {
	fails?: (check: SharedCheck, shard: string[]) => boolean;
	extra?: object;
	noCheckout?: string;
	satisfied?: Map<string, CheckObservation>;
	signal?: AbortSignal;
	onRun?: (check: SharedCheck) => void;
}
