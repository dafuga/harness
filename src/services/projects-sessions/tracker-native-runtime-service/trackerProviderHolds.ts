// @harness-uid u_bl6xl2h4a3
import { createHash } from 'node:crypto';
import type { TrackerTmuxAdapter } from '../../../adapters/projects-sessions/TrackerTmuxAdapter';
import type { TrackerProvider } from '../../../utils/agents-providers/parseTrackerModelSpec.types';
import { isAntigravityClaude } from '../../../utils/agents-providers/parseTrackerModelSpec';
import type { TrackerRunReceipt } from '../../agents-providers/TrackerDispatcherService.types';
import {
	attemptKey,
	trackerCloudNode
} from '../../agents-providers/tracker-dispatcher-service/launchEligibility';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { trackerWatchdogSessionName } from '../WatchdogPaneService';
import type { WatchdogPane } from '../WatchdogPaneService.types';
import { recordWatchdogAlert } from './trackerHostWatchdogAlerts';
import { isCodexRateLimitExhausted, watchCodexRateLimits } from './trackerCodexRateLimits';
import {
	antigravityClaudePool,
	trackerAntigravityRemaining,
	trackerQuotaRemaining
} from './trackerQuotaReading';
import type { TrackerHostSession } from './trackerHostLaunch.types';

export const trackerProviders = ['codex', 'claude', 'gemini'] as const;
export const trackerQuotaPools = [...trackerProviders, antigravityClaudePool] as const;

export function trackerRunQuotaPool<Cli extends string>(
	cli: Cli,
	model?: string | null
): Cli | typeof antigravityClaudePool {
	return cli === 'gemini' && isAntigravityClaude(model) ? antigravityClaudePool : cli;
}

// A notice counts only behind the CLI's own glyph, so quoted text in a transcript is ignored.
const notices: Record<TrackerProvider, RegExp> = {
	codex:
		/^\s*■\s+(?:you['’]ve hit your usage limit|workspace (?:owner|member) credits (?:are )?depleted|(?:you['’]re )?out of credits|spend limit (?:was )?reached)/i,
	claude:
		/^\s*⎿\s+(?:you['’]ve (?:hit|reached) your (?:(?:session|5-hour|weekly|usage) )?limit|you['’]ve reached your usage limit|you['’]re out of (?:extra )?usage|credit balance is too low)/i,
	gemini:
		/^\s*(?:Error:|✖|✕)\s+(?:.*\b(?:baseline quota|(?:five|5)[ -]hour (?:quota|limit)|weekly (?:quota|limit))\b.*\b(?:exhausted|reached|exceeded)\b|you have exhausted your capacity on this model)/i
};
const creditWarning =
	/using (?:available )?credits|continu(?:e|ing) (?:with|on) credits automatically/i;
const escape = '\u001b';
const styles = new RegExp(escape + '\\[[0-9;:]*m', 'g');

const holdKey = (cli: string) => `autolaunch_quota_${cli}`;

export function trackerQuotaHold(store: TrackerPersistenceService, cli: string): string | null {
	const held = store.getMeta(holdKey(cli));
	return held === '' ? null : held;
}

export function heldTrackerProviders(store: TrackerPersistenceService): TrackerProvider[] {
	return trackerProviders.filter((cli) => trackerQuotaHold(store, cli));
}

export function clearTrackerQuotaHold(store: TrackerPersistenceService, cli: string): void {
	store.writeMeta({ [holdKey(cli)]: '' });
}

const codexPauseKey = 'tracker_codex_paused_until';

/** The launcher records its configured pause so every reader on this computer agrees. */
export function configuredTrackerProviderHold(
	store: TrackerPersistenceService,
	codexPausedUntil = '',
	now: () => number = Date.now
) {
	if ((store.getMeta(codexPauseKey) ?? '') !== codexPausedUntil)
		store.writeMeta({ [codexPauseKey]: codexPausedUntil });
	return (cli: string, model?: string) =>
		trackerProviderHold(store, trackerRunQuotaPool(cli, model), now());
}

export function trackerCodexPause(store: TrackerPersistenceService, now: number) {
	const stored = store.getMeta(codexPauseKey);
	const until = stored === '' ? null : stored;
	return { codex_paused: now < Date.parse(until ?? ''), codex_paused_until: until };
}

/** Why this computer may not start `cli` now. */
export function trackerProviderHold(
	store: TrackerPersistenceService,
	cli: string,
	now: number
): string | null {
	if (trackerQuotaHold(store, cli)) return `${cli} quota exhausted on ${store.node}`;
	if (cli === 'codex' && isCodexRateLimitExhausted(store, now))
		return `codex quota exhausted on ${store.node}`;
	if (cli === 'claude' && trackerQuotaRemaining(cli, now) === 0)
		return `claude quota exhausted on ${store.node}`;
	if (cli === 'gemini' || cli === antigravityClaudePool)
		return antigravityQuotaHold(store, cli, now);
	const pause = trackerCodexPause(store, now);
	return cli === 'codex' && pause.codex_paused
		? `Codex paused until ${pause.codex_paused_until}`
		: null;
}

function antigravityQuotaHold(
	store: TrackerPersistenceService,
	pool: 'gemini' | typeof antigravityClaudePool,
	now: number
) {
	const left = trackerAntigravityRemaining(store, pool, now);
	if (left === 0) return `${pool} quota exhausted on ${store.node}`;
	return left === null && pool === antigravityClaudePool
		? `Antigravity Claude and GPT quota is unknown on ${store.node}`
		: null;
}

/** The exhaustion notice on a screen. Codex never falls back to credits; Claude warnings still ignore credits. */
export function trackerQuotaNotice(screen: string, cli: TrackerProvider): string | null {
	const lines = screen.replace(styles, '').split('\n');
	const found = lines.find(
		(line, index) =>
			notices[cli].test(line) &&
			(cli === 'codex' || !creditWarning.test(`${line} ${lines[index + 1]?.trim() ?? ''}`))
	);
	return found?.trim() ?? null;
}

/** Capture only the panes of this computer's own runs. */
export async function watchTrackerQuota(
	store: TrackerPersistenceService,
	{
		tmux,
		runs,
		now
	}: { tmux?: TrackerTmuxAdapter; runs: readonly TrackerRunReceipt[]; now: number },
	signal: AbortSignal
): Promise<void> {
	await watchCodexRateLimits(store, { now, signal }).catch(() => {});
	signal.throwIfAborted();
	const names = runs.flatMap(({ tmux: name }) =>
		name && trackerWatchdogSessionName.test(name) ? [name] : []
	);
	if (!tmux || !names.length) return;
	const panes = await tmux.scan(signal, new RegExp(`^(?:${names.join('|')})$`));
	signal.throwIfAborted();
	observeTrackerQuota(store, { runs, panes, now });
}

/** Hold a provider the first time one of its runs shows a notice. */
export function observeTrackerQuota(
	store: TrackerPersistenceService,
	{
		runs,
		panes,
		now
	}: { runs: readonly TrackerRunReceipt[]; panes: readonly WatchdogPane[]; now: number }
): void {
	for (const run of runs) {
		const cli = trackerProviders.find((provider) => provider === run.cli);
		if (!cli) continue;
		const pane = panes.find(({ name, runnerSocket }) => runnerSocket && name === run.tmux);
		const notice = pane?.screen && trackerQuotaNotice(pane.screen, cli);
		if (notice)
			recordExhaustion(store, { run, cli: trackerRunQuotaPool(cli, run.model), notice, now });
	}
}

const cloudClaudeQuota =
	/you['’]?ve (?:hit|reached) your (?:(?:session|5-hour|weekly|usage) )?limit|you['’]?re out of (?:extra )?usage|credit balance is too low|rate[_ ]limit/i;

/** A headless process may exit before the watchdog can observe its terminal. */
export function observeTrackerExitQuota(
	store: TrackerPersistenceService,
	{
		runs,
		sessions,
		now
	}: {
		runs: readonly TrackerRunReceipt[];
		sessions: readonly TrackerHostSession[];
		now: number;
	}
): void {
	const candidates = new Map(
		runs
			.filter(({ cli, launch_target }) => cli === 'gemini' || launch_target === trackerCloudNode)
			.map((run) => [attemptKey(run), run])
	);
	for (const { key, state, diagnostic, cloudReason } of sessions) {
		const run = candidates.get(key);
		if (!run || state !== 'exited') continue;
		const text = diagnostic ?? cloudReason;
		if (!text) continue;
		if (run.cli === 'gemini') {
			const notice = trackerQuotaNotice(text, 'gemini');
			if (notice)
				recordExhaustion(store, {
					run,
					cli: trackerRunQuotaPool('gemini', run.model),
					notice,
					now
				});
			continue;
		}
		if (run.cli === 'claude' && cloudClaudeQuota.test(text))
			recordExhaustion(store, { run, cli: 'claude', notice: text, now });
	}
}

function recordExhaustion(
	store: TrackerPersistenceService,
	{
		run,
		cli,
		notice,
		now
	}: {
		run: TrackerRunReceipt;
		cli: (typeof trackerQuotaPools)[number];
		notice: string;
		now: number;
	}
) {
	// Remember each run's notice, even during a hold, so clearing is not undone by old screen text.
	const evidenceKey = `autolaunch_quota_evidence_${cli}:${run.id}`;
	const evidence = createHash('sha256').update(notice).digest('hex');
	if (store.getMeta(evidenceKey) === evidence) return;
	if (trackerQuotaHold(store, cli)) {
		store.writeMeta({ [evidenceKey]: evidence });
		return;
	}
	store.writeMeta({ [evidenceKey]: evidence, [holdKey(cli)]: new Date(now).toISOString() });
	const reason = `${cli} quota exhausted on ${store.node}; new ${cli} starts are held. After verifying quota is back, run tracker autolaunch clear-quota ${cli} on ${store.node}.`;
	recordWatchdogAlert(
		store,
		{ itemId: run.item_id, kind: 'quota-hold', reason, identity: `${run.id}:${evidence}` },
		now
	);
}
