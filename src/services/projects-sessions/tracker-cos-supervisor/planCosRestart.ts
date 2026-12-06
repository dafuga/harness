// @harness-uid u_vwhzppynkw
import type { CosRestartPlan, CosSupervisorState } from '../TrackerCosSupervisorService.types';

export const cosHealthyAfter = 10 * 60_000;
const longestWait = 15 * 60_000;
// The first restart plus this many that also died quickly is a crash loop worth reporting.
const quickDeathsBeforeAlert = 3;

/**
 * Restart at once the first time, back off while restarts keep dying, and give up resuming a
 * conversation that died straight after being resumed. It never stops trying.
 */
export function planCosRestart(
	state: CosSupervisorState,
	{ now, resumable }: { now: number; resumable: boolean }
): CosRestartPlan {
	if (now < state.retryAt) return { action: 'wait' };
	const quick = state.startedAt != null && now - state.startedAt < cosHealthyAfter;
	const failures = quick ? state.failures + 1 : 1;
	const wait = failures > 1 ? Math.min(60_000 * 2 ** (failures - 1), longestWait) : 0;
	return {
		action: 'start',
		mode: resumable && !(quick && state.mode === 'resume') ? 'resume' : 'fresh',
		failures,
		retryAt: now + wait,
		alert: failures === quickDeathsBeforeAlert + 1
	};
}
