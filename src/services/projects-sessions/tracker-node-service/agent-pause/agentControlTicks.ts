// @harness-uid u_gvqtr5mdwv
import { homedir } from 'node:os';
import { join } from 'node:path';
import { TrackerItemReadRepository } from '../../../../repositories/projects-sessions/TrackerItemReadRepository';
import { TrackerRunReadRepository } from '../../../../repositories/projects-sessions/TrackerRunReadRepository';
import { ensureDetachedCheckSchema } from '../../tracker-native-runtime-service/trackerDetachedChecks';
import type { TrackerNativeRuntimeOptions } from '../../TrackerNativeRuntimeService.types';
import type { TrackerPersistenceService } from '../../TrackerPersistenceService';
import { trackerAgentControl } from '../trackerAgentControl';
import type { TrackerNodeConfig } from '../trackerNodeConfig.types';
import { agentPauseHost } from './agentPauseHost';
import { namesMergeOwner } from './agentPauseRun';
import { releaseWorkingRuns } from './agentResume';
import { forgetEndedRuns } from './pausedRuns';
import { agentPauseTransition } from './agentPauseTransition';
import type { AgentPauseHostConfig, AgentRun } from './agentPause.types';

/** While the hub does not offer agent controls, ask again only this often. */
const retryAfter = 60_000;

/** Start the control poll on a computer that launches and watches its own managed sessions. */
export function agentControlTicks(
	config: TrackerNodeConfig,
	{ store }: { store: TrackerPersistenceService },
	{ links }: Pick<TrackerNativeRuntimeOptions, 'links'>
) {
	const host = hostConfig(config);
	const link = links?.find((candidate) => candidate.link !== 'peer' && candidate.nodeScoped);
	if (!host || !link) return {};
	const runs = new TrackerRunReadRepository(store.database, store.node);
	const note = (itemId: string, text: string) =>
		store.appendLocal({ itemId, fields: { 'note+': text } });
	const options = {
		store,
		runs,
		note,
		host: agentPauseHost(host),
		mergeOwner: (run: AgentRun, brief: string) => ownsMerge(store, run, brief)
	};
	const transition = agentPauseTransition(options);
	const poll = trackerAgentControl({ store, link, runs, transition });
	let after = 0;
	return {
		'agent-controls': async (signal: AbortSignal) => {
			forgetEndedRuns(store, new Set(runs.activeLocal().map(({ id }) => Number(id))));
			await releaseWorkingRuns(options, signal);
			if (Date.now() < after) return;
			after = Date.now() + retryAfter;
			await poll(signal);
			after = 0;
		}
	};
}

function hostConfig(config: TrackerNodeConfig): AgentPauseHostConfig | undefined {
	const effects = config.hostEffects;
	if (config.role !== 'spoke' || effects?.mode !== 'active') return undefined;
	const { launch, watchdog } = effects;
	if (!launch || !('managed' in launch) || !watchdog || !('tmux' in watchdog)) return undefined;
	const { stateDirectory, native } = launch.managed;
	return {
		node: config.node,
		tmux: watchdog.tmux,
		stateDirectory,
		roots: transcriptRoots(watchdog.transcriptRoots, native?.profile)
	};
}

function transcriptRoots(configured: readonly string[] = [], profile?: string): string[] {
	const codex = profile ? [join(profile, '.codex', 'sessions')] : [];
	return [...configured, join(homedir(), '.claude', 'projects'), ...codex];
}

/** A recorded merge handoff, or item text or a brief that names this run. */
function ownsMerge(store: TrackerPersistenceService, run: AgentRun, brief: string): boolean {
	ensureDetachedCheckSchema(store.database);
	const handoff = store.database
		.prepare(
			`SELECT 1 FROM tracker_detached_checks WHERE item_id = ?
			AND state IN ('waiting', 'ready', 'held')`
		)
		.get(run.itemId);
	if (handoff) return true;
	const item = new TrackerItemReadRepository(store.database).getStored(run.itemId);
	if (/\bmerge[- ](?:train|owner)\b/i.test(item.title ?? '')) return true;
	const notes = item.notes_log.map(({ text }) => text);
	return namesMergeOwner([brief, ...notes].join('\n'), run);
}
