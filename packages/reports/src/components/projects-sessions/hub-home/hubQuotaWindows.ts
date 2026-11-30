// @harness-uid u_q7wkm4nd2s
import type {
	HomeLimit,
	HomeSubscription
} from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import { warningFor, warningLabel } from './hubHomePresentation';
import { runTime } from './hubHomeTime';

/** Claude Code's own name for the weekly limit that covers every model. */
const claudeWeekly = 'Current week (all models)';

const isShort = (limit: HomeLimit) => /^5-hour/i.test(limit.label);
const isModel = (limit: HomeLimit) => limit.id.startsWith('weekly-');

/**
 * @pure A subscription's limits by the place each takes: the weekly one on the whole account is the
 * main reading and the 5-hour one is secondary. A plan with another long window shows that one
 * under its own name; the 5-hour window never stands in for a missing week.
 */
export function quotaWindows(provider: HomeSubscription['provider'], limits: HomeLimit[]) {
	const weekly = limits.find((limit) => limit.id === 'weekly' || /^weekly$/i.test(limit.label));
	const found = weekly ?? limits.find((limit) => !isShort(limit) && !isModel(limit));
	const short = limits.find(isShort);
	const main = weekly && provider === 'claude' ? { ...weekly, label: claudeWeekly } : found;
	return { main, short, others: limits.filter((limit) => limit !== found && limit !== short) };
}

/** Use the short weekly label for the whole-account Claude window. */
export function compactMainLabel(limit: HomeLimit) {
	return limit.id === 'weekly' || limit.label === claudeWeekly ? 'Weekly' : limit.label;
}

function shortReset(time: string | null, now: number) {
	if (!time) return 'reset time unknown';
	return Date.parse(time) <= now ? 'reset due' : `resets ${runTime(time)}`;
}

/** The small line under the weekly bar; a limit running low also says so in words. */
export function shortLine(limit: HomeLimit, now: number) {
	const line = `5-hour: ${limit.left}% left, ${shortReset(limit.resetsAt, now)}`;
	return warningFor(limit.left) ? `${line} · ${warningLabel(limit)}` : line;
}
