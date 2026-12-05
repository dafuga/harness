// @harness-uid u_wlip653voz
import type { TrackerAdapterSource } from '../../../repositories/projects-sessions/TrackerAdapterRepository.types';
import type {
	TrackerAdapterIntakeContext,
	TrackerAdapterWriteError,
	TrackerGithubAdapterProvider,
	TrackerGithubIssue
} from '../TrackerAdapterPollService.types';
import { missingTrackedGithubItemKind } from '../tracker-native-runtime-service/trackerCosInbox';
import { recordWatchdogAlert } from '../tracker-native-runtime-service/trackerHostWatchdogAlerts';
import { readWatchdogAlerts } from '../tracker-native-runtime-service/trackerHostWatchdogState';
import {
	assertTrackerPollActive,
	githubReconciliationError,
	TrackerAdapterPollError
} from './trackerAdapterPollError';

const writeBackError = 'Tracker adapter write-back failed';

export async function completeTrackerGithubPoll(
	context: TrackerAdapterIntakeContext,
	source: TrackerAdapterSource,
	signal: AbortSignal
) {
	const synced = await syncBack(context, source, signal);
	await reconcileTrackedGithubIssues(context, source, signal);
	assertTrackerPollActive(signal);
	return synced;
}

async function reconcileTrackedGithubIssues(
	{ dependencies, repository, store }: TrackerAdapterIntakeContext,
	source: TrackerAdapterSource,
	signal: AbortSignal
): Promise<void> {
	const issues = await readTrackedIssues(dependencies.provider, source, signal);
	if (!issues) return;
	assertTrackerPollActive(signal);
	const prefix = `${missingTrackedGithubItemKind}:${source.id}:`;
	const active = new Set<string>();
	const now = (dependencies.now ?? Date.now)();
	for (const issue of issues) {
		if (!isOpenTrackedIssue(issue) || repository.hasLiveIssueLink(source.id, String(issue.id)))
			continue;
		const key = `${prefix}${issue.id}`;
		if (active.has(key)) continue;
		active.add(key);
		const url = `https://github.com/${source.target}/issues/${issue.number}`;
		recordWatchdogAlert(
			store,
			{
				itemId: 'unknown',
				kind: missingTrackedGithubItemKind,
				key,
				identity: key,
				reason: `GitHub issue has a tracked label but no live Tracker item: ${url}`,
				localOnly: true
			},
			now
		);
	}
	const alerts = Object.entries(readWatchdogAlerts(store));
	const remaining = alerts.filter(([key]) => !key.startsWith(prefix) || active.has(key));
	if (remaining.length !== alerts.length)
		store.writeMeta({ watchdog_alerts: JSON.stringify(Object.fromEntries(remaining)) });
}

async function readTrackedIssues(
	provider: TrackerGithubAdapterProvider,
	source: TrackerAdapterSource,
	signal: AbortSignal
) {
	try {
		return await provider.readTrackedIssues?.(source, signal);
	} catch {
		throw new TrackerAdapterPollError(githubReconciliationError);
	}
}

function isOpenTrackedIssue(issue: TrackerGithubIssue): boolean {
	return (
		issue.state === 'open' &&
		!issue.pull_request &&
		issue.labels.some(({ name }) => name.toLowerCase() === 'tracked')
	);
}

async function syncBack(
	{ dependencies, repository }: TrackerAdapterIntakeContext,
	source: TrackerAdapterSource,
	signal: AbortSignal
) {
	const { provider, hasStarted } = dependencies;
	const sync_errors: TrackerAdapterWriteError[] = [];
	let synced_back = 0;
	if (!provider.markTracked || !hasStarted) return { synced_back, sync_errors };
	for (const link of repository.pending(source.id)) {
		assertTrackerPollActive(signal);
		const item = repository.item(link.item_id);
		if (!item || item.deleted) continue;
		try {
			if (!hasStarted(item.id)) continue;
			await provider.markTracked(source, link.external_key, signal);
			assertTrackerPollActive(signal);
			repository.acknowledgeWrite(link);
			synced_back++;
		} catch {
			assertTrackerPollActive(signal);
			sync_errors.push({ external_id: link.external_id, error: writeBackError });
		}
	}
	return { synced_back, sync_errors };
}
