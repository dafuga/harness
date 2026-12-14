// @harness-uid u_rzpjc6wqqy
import type { TrackerLaunchPick } from '../TrackerDispatcherService.types';

/** Declared so that checking any subset of files gives the same union. */
export type TrackerDueLaunchPreview =
	| { target: string; pick: TrackerLaunchPick; reason: string; transferred: boolean }
	| { reason: string; target?: undefined; pick?: undefined; transferred?: undefined };
