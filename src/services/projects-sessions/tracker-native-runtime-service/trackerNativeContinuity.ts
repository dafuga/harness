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

/** The hub reconciles release waits from the same replicated notes the owner reads. */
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
		WHERE i.deleted = 0 AND i.kind = 'task' AND i.status IN ('open','in_progress','blocked')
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
				queued: history.some(({ state }) => state === 'queued')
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
		queued
	}: { commit: string; now: number; enabled: boolean; queued: boolean }
) {
	const wait = item.status === 'blocked' && waitPattern.exec(item.blocked_reason ?? '');
	const wake = wait ? Date.parse(wait[3]) : lastWake(item, commit);
	const alert = (reason: string, identity = wait ? wait[2] : commit) =>
		recordWatchdogAlert(
			store,
			{ itemId: item.id, kind: 'release-continuity', identity, reason },
			now
		);
	if (!item.owner?.trim()) {
		alert('The approved native rollout has no named owner.');
		return;
	}
	const terminal = wait && wait[1] === 'check' && terminalReceipt(item, commit, wait[2]);
	if (terminal && reconcileCheck(store, item, terminal, { now, enabled })) return;
	if (!Number.isFinite(wake)) {
		alert('The approved native rollout has no live run or timed dependency receipt.');
	} else if (now > wake + overdue) {
		alert(
			queued
				? 'The native rollout launch missed its wake-up by five minutes.'
				: 'The native rollout dependency missed its wake-up by five minutes.'
		);
	}
}

function lastWake(item: TrackerItem, commit: string) {
	const wake = item.notes_log.filter(({ text }) => text.startsWith(resumePrefix + commit)).at(-1);
	return wake ? Date.parse(wake.at) : Number.NaN;
}

function terminalReceipt(item: TrackerItem, commit: string, request: string) {
	for (const { text } of item.notes_log.toReversed()) {
		const match = resultPattern.exec(text);
		if (match?.[2] === commit && match[3] === request)
			return { status: match[1], commit, request, text };
	}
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
	const base = status === 'blocked' && text.endsWith(staleReport) && basePattern.exec(text)?.[1];
	if (
		base &&
		item.notes_log.some(
			({ text }) => text.startsWith(resumePrefix) && text.includes(`one retry for main ${base}.`)
		)
	) {
		recordWatchdogAlert(
			store,
			{
				itemId: item.id,
				kind: 'release-continuity',
				identity: request,
				reason: `The native rollout already retried against main ${base}. The release owner must reconcile the new failure.`
			},
			now
		);
		return true;
	}
	if (status !== 'passed' && !base) return false;
	if (!enabled || trackerStoredSchedulingHold({ ...item, status: 'in_progress' }, now)) return true;
	const next = base
		? `Use the saved checkout for one retry for main ${base}. Rebase and submit the exact replacement check. Preserve approval for every install.`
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

function pageLeaseOwner(
	store: TrackerPersistenceService,
	rollout: string,
	request: string,
	now: number
) {
	const item = store.database
		.prepare('SELECT 1 FROM items WHERE id = ? AND deleted = 0')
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
