// @harness-uid u_bl6xl2h4a3
import { TrackerItemReadRepository } from '../../../repositories/projects-sessions/TrackerItemReadRepository';
import type { TrackerItem } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import { TrackerRunReadRepository } from '../../../repositories/projects-sessions/TrackerRunReadRepository';
import { trackerStoredSchedulingHold } from '../../../repositories/projects-sessions/tracker-dispatch-repository/dispatchItemFields';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { recordWatchdogAlert } from './trackerHostWatchdogAlerts';

const approvalPrefix = 'Approved native rollout ';
const resumePrefix = 'Tracker native rollout wake-up for ';
const approvalPattern =
	/^Approved native rollout ([a-f0-9]{40}); pending: (?:mac|mb2|iphone)(?:, (?:mac|mb2|iphone))*$/;
const waitPattern =
	/^Waiting on native release (check|dependency) ([a-z0-9][a-z0-9.-]{0,79}) until (\S+)$/;
const resultPattern =
	/^Shared check (passed|failed|blocked|cancelled) on [\w.-]+ for ([a-f0-9]{40}) \(request ([a-f0-9-]{36})\)\./;
const basePattern = /(?:\b[Aa]gainst main) ([a-f0-9]{40})\./;
const staleReport = 'The exact candidate is behind main. Rebase the candidate and resubmit.';
const leaseReport = 'The shared Git remote did not accept the check lease.';
const overdue = 5 * 60_000;
const leaseOwner = 'av30fy1m3d';
export function reconcileNativeRollouts(
	store: TrackerPersistenceService,
	now: number,
	enabled: boolean
) {
	const items = new TrackerItemReadRepository(store.database, () => now);
	const runs = new TrackerRunReadRepository(store.database, store.node);
	const rows = store.database
		.prepare(
			`
		SELECT DISTINCT i.id FROM items i JOIN item_notes n ON n.item_id = i.id
		WHERE i.deleted = 0 AND coalesce(i.kind, 'task') = 'task' AND i.status IN ('open','in_progress','blocked')
		AND n.text GLOB 'Approved native rollout *'
	`
		)
		.all() as { id: string }[];
	for (const { id } of rows) {
		const item = items.getStored(id);
		const approval = item.notes_log.filter(({ text }) => text.startsWith(approvalPrefix)).at(-1);
		const commit = approval && approvalPattern.exec(approval.text)?.[1];
		if (!commit) continue;
		const history = runs.list({ itemId: id });
		const live = history.some(({ state }) => ['running', 'observed', 'verifying'].includes(state));
		if (!live)
			inspectRollout(store, item, {
				commit,
				now,
				enabled,
				queuedAt: history.filter(({ state }) => state === 'queued').at(-1)?.queued_at
			});
	}
}

function inspectRollout(
	store: TrackerPersistenceService,
	item: TrackerItem,
	{
		commit,
		now,
		enabled,
		queuedAt
	}: { commit: string; now: number; enabled: boolean; queuedAt?: number | null }
) {
	const wait = readReleaseWait(item);
	if (!item.owner?.trim()) {
		rolloutAlert(
			store,
			item.id,
			{
				identity: wait?.receipt ?? commit,
				reason: 'The approved native rollout has no named owner.'
			},
			now
		);
		return;
	}
	const terminal = checkWaitReceipt(item, commit, wait);
	if (terminal && reconcileCheck(store, item, terminal, { now, enabled })) return;
	const reason = releaseWakeStatus(item, wait, { commit, now, queuedAt });
	if (reason) rolloutAlert(store, item.id, { identity: wait?.receipt ?? commit, reason }, now);
}

function readReleaseWait(item: TrackerItem) {
	if (item.status !== 'blocked') return undefined;
	const match = waitPattern.exec(item.blocked_reason ?? '');
	return match && { kind: match[1], receipt: match[2], wake: Date.parse(match[3]) };
}

function checkWaitReceipt(
	item: TrackerItem,
	commit: string,
	wait: ReturnType<typeof readReleaseWait>
) {
	return wait?.kind === 'check' ? terminalReceipt(item, commit, wait.receipt) : undefined;
}

function releaseWakeStatus(
	item: TrackerItem,
	wait: ReturnType<typeof readReleaseWait>,
	{ commit, now, queuedAt }: { commit: string; now: number; queuedAt?: number | null }
) {
	const wake = wait?.wake ?? queuedAt ?? lastWake(item, commit);
	if (!Number.isFinite(wake))
		return 'The approved native rollout has no live run or timed dependency receipt.';
	if (now <= wake + overdue) return undefined;
	return queuedAt != null
		? 'The native rollout launch missed its wake-up by five minutes.'
		: 'The native rollout dependency missed its wake-up by five minutes.';
}

function rolloutAlert(
	store: TrackerPersistenceService,
	itemId: string,
	{ identity, reason }: { identity: string; reason: string },
	now: number
) {
	recordWatchdogAlert(store, { itemId, kind: 'release-continuity', identity, reason }, now);
}

function lastWake(item: TrackerItem, commit: string) {
	const wake = item.notes_log
		.filter(({ text }) => text.startsWith(resumePrefix + commit) || /^unblocked(?:$|:)/.test(text))
		.at(-1);
	return wake ? Date.parse(wake.at) : Number.NaN;
}

function terminalReceipt(item: TrackerItem, commit: string, request: string) {
	for (let index = item.notes_log.length - 1; index >= 0; index--) {
		const { text } = item.notes_log[index];
		const match = resultPattern.exec(text);
		if (match?.[2] === commit && match[3] === request)
			return { status: match[1], commit, request, text };
	}
	return undefined;
}

function reconcileCheck(
	store: TrackerPersistenceService,
	item: TrackerItem,
	{
		status,
		commit,
		request,
		text
	}: { status: string; commit: string; request: string; text: string },
	{ now, enabled }: { now: number; enabled: boolean }
) {
	if (status === 'blocked' && text.endsWith(leaseReport)) {
		pageLeaseOwner(store, item.id, request, now);
		return true;
	}
	const base = staleBase(status, text);
	const failure = releaseCheckHold(item, { status, text, request, base });
	if (failure) {
		rolloutAlert(store, item.id, { identity: request, reason: failure }, now);
		return true;
	}
	if (!enabled || trackerStoredSchedulingHold({ ...item, status: 'in_progress' }, now))
		return false;
	const next = base
		? `Use the saved checkout for one retry for main ${base}. Run bun scripts/retry-native-release-check.ts ${item.id} ${commit} ${base}. Verify the replacement SHA and preserve the approval gates before installing.`
		: 'Read the terminal check receipt and continue within the current rollout approval.';
	store.appendLocal({
		itemId: item.id,
		fields: {
			status: 'in_progress',
			blocked_reason: null,
			'note+': `${resumePrefix}${commit} from check ${request}. ${next}`
		}
	});
	return true;
}

function staleBase(status: string, text: string) {
	return status === 'blocked' && text.endsWith(staleReport)
		? basePattern.exec(text)?.[1]
		: undefined;
}

function releaseCheckHold(
	item: TrackerItem,
	{ status, text, request, base }: { status: string; text: string; request: string; base?: string }
) {
	if (base) {
		const previous = item.notes_log.some(
			({ text }) => text.startsWith(resumePrefix) && text.includes(`one retry for main ${base}.`)
		);
		if (previous)
			return `The native rollout already retried against main ${base}. The release owner must reconcile the new failure.`;
		return undefined;
	}
	if (status === 'passed' && text.includes(' Mode release.')) return undefined;
	return `Native release check ${request} ended ${status} without qualifying release verification. The release owner must reconcile its receipt.`;
}

function pageLeaseOwner(
	store: TrackerPersistenceService,
	rollout: string,
	request: string,
	now: number
) {
	const item = store.database
		.prepare(
			"SELECT 1 FROM items WHERE id = ? AND deleted = 0 AND status IN ('open', 'in_progress', 'blocked')"
		)
		.get(leaseOwner);
	recordWatchdogAlert(
		store,
		{
			itemId: item ? leaseOwner : rollout,
			key: `${leaseOwner}:release-check-lease:${rollout}`,
			kind: 'release-check-lease',
			identity: request,
			reason: `Shared check ${request} for native rollout ${rollout} failed its Git lease. Route to the check owner (av30fy).`
		},
		now
	);
}
