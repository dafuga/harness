// @harness-uid u_kw7hf3onif
import type { TaskLaunchEvent } from '../../../repositories/agents-providers/ModuleTaskRepository.types';

/**
 * Wall limit of one part's worker turn, in minutes. In build run 106 (build/sbk6zejn71, the code
 * stages of 36 parts in build.json) the longest turn took 5.56 min, for Card frame; SettingsRow's
 * 12.46 min was 3 min of work held open by a background command. Three times the longest turn.
 */
export const partLimitMinutes = 17;

/**
 * Aborts as a timeout, like the signal it replaces, so the task still records that cause. The
 * limit counts work: its clock stands still while a launch waits for CPU and memory admission,
 * as six turns of build 71xe2nv4d7 did for 6 to 17 min, and `waited` says for how long.
 */
export function partLimit() {
	const limit = new AbortController();
	const reason = `stopped at the ${partLimitMinutes} min part limit`;
	const stop = () => limit.abort(new DOMException(reason, 'TimeoutError'));
	let left = partLimitMinutes * 60_000;
	let since = Date.now();
	let waitedMs = 0;
	let timer: ReturnType<typeof setTimeout> | undefined = setTimeout(stop, left);
	const onLaunch = ({ state }: TaskLaunchEvent) => {
		const now = Date.now();
		if (state === 'started' && !timer) {
			waitedMs += now - since;
			timer = setTimeout(stop, left);
		} else if (state !== 'started' && timer) {
			clearTimeout(timer);
			timer = undefined;
			left -= now - since;
		} else return;
		since = now;
	};
	return {
		signal: limit.signal,
		reason,
		onLaunch,
		/** Time this turn's launches waited so far, a wait still going on included. */
		waited: () => waitedMs + (timer ? 0 : Date.now() - since),
		clear: () => clearTimeout(timer)
	};
}
