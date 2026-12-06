// @harness-uid u_ikuio3eyea
import { homedir } from 'node:os';
import { join } from 'node:path';
import { readQuotaTranscriptUsage } from '../../../adapters/projects-sessions/tracker-quota-usage/readQuotaTranscriptUsage';
import { trackerManagedToken } from '../../../adapters/projects-sessions/tracker-tmux-adapter/trackerManagedLaunchReceipt';
import type { TrackerRunReadRepository } from '../../../repositories/projects-sessions/TrackerRunReadRepository';
import { trackerQuotaUsage } from '../../../utils/projects-sessions/trackerQuotaUsage';
import type {
	QuotaEscalationEvent,
	QuotaUsageReading
} from '../../../utils/projects-sessions/trackerQuotaUsage.types';
import type { TrackerNativeRuntimeOptions } from '../TrackerNativeRuntimeService.types';

const day = 86_400_000;
const refreshMs = 300_000;

/** Refresh counts off the dispatch path. A failed scan leaves the prior timestamp intact. */
export function localTrackerQuotaUsage(
	runs: TrackerRunReadRepository,
	options: TrackerNativeRuntimeOptions
) {
	const roots = transcriptRoots(options);
	let latest: QuotaUsageReading | undefined;
	let next = -Infinity;
	let pending = false;
	return (at: number, signal: AbortSignal) => {
		if (at >= next && !pending && !signal.aborted) {
			next = at + refreshMs;
			pending = true;
			void Promise.resolve()
				.then(() => readQuotaTranscriptUsage(roots, attemptOwners(runs, at), at))
				.then((reading) => {
					const stored = runs.localQuotaEscalations() as QuotaEscalationEvent[];
					const merged = trackerQuotaUsage([], at, stored).escalations;
					if (!signal.aborted)
						latest = merged?.length ? { ...reading, escalations: merged } : reading;
				})
				.catch(() => undefined)
				.finally(() => (pending = false));
		}
		return latest;
	};
}

function transcriptRoots({ hostEffects }: TrackerNativeRuntimeOptions) {
	const home = homedir();
	const launch = hostEffects?.launch;
	const profile = launch && 'managed' in launch ? launch.managed.native?.profile : undefined;
	return {
		claude: [join(home, '.claude', 'projects')],
		codex: [
			join(home, '.codex', 'sessions'),
			...(profile ? [join(profile, '.codex', 'sessions')] : []),
			...(hostEffects?.watchdog?.transcriptRoots ?? [])
		],
		gemini: [join(home, '.gemini', 'tmp'), join(home, '.gemini', 'antigravity-cli', 'brain')]
	};
}

function attemptOwners(runs: TrackerRunReadRepository, at: number) {
	return new Map(
		runs.localQuotaAttempts(at - day).flatMap((run) => {
			if (run.auto_token == null || run.attempt == null) return [];
			const key = JSON.stringify([run.item_id, run.auto_token, run.attempt]);
			return [[trackerManagedToken(run.node, key), { itemId: run.item_id, model: run.model }]];
		})
	);
}
