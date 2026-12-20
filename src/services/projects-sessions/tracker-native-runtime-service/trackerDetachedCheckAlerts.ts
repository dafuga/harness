// @harness-uid u_bl6xl2h4a3
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { recordWatchdogAlert } from './trackerHostWatchdogAlerts';
import {
	detachedCheckAlertKind,
	getDetachedCheck,
	parseDetachedCheckHandoff
} from './trackerDetachedChecks';
import type { DetachedCheckRecord } from './trackerDetachedChecks.types';

/**
 * Whether a detached-verification handoff handles a stall report: active waits stay quiet,
 * while a failed or superseded handoff alerts the owner once instead of a retro.
 */
export function detachedCheckHandlesReport(
	store: TrackerPersistenceService,
	item: { id: string; blocked_reason?: string | null },
	now: number
): boolean {
	const record = getDetachedCheck(store.database, item.id);
	if (record && (record.state === 'failed' || record.state === 'superseded')) {
		alertDetachedCheck(store, { record, at: now, detail: record.state });
		return true;
	}
	if (parseDetachedCheckHandoff(item.blocked_reason)) return true;
	return Boolean(record?.state === 'waiting' && item.blocked_reason == null);
}

export interface DetachedCheckAlertInput {
	record: DetachedCheckRecord;
	at: number;
	detail: string;
	counted?: string;
}

/** Raise at most one watchdog alert per detached-check identity (request, state, head, run). */
export function alertDetachedCheck(
	store: TrackerPersistenceService,
	input: DetachedCheckAlertInput
): string {
	const { record, at, detail } = input;
	const counted = input.counted ?? detail;
	const alertKey = `${record.item_id}:${detachedCheckAlertKind}:${record.request_id}:${counted}:${record.head ?? ''}:${record.github_run ?? ''}`;
	recordWatchdogAlert(
		store,
		{
			itemId: record.item_id,
			kind: detachedCheckAlertKind,
			key: `${record.item_id}:${detachedCheckAlertKind}`,
			reason: alertReason(record, detail),
			identity: alertKey,
			localOnly: true
		},
		at
	);
	if (record.last_alert_key !== alertKey)
		store.database
			.prepare(
				'UPDATE tracker_detached_checks SET last_alert_key = ?, updated_at = ? WHERE item_id = ?'
			)
			.run(alertKey, at, record.item_id);
	return alertKey;
}

function alertReason(record: DetachedCheckRecord, detail: string): string {
	const checks = [
		`shared check ${record.request_id}`,
		record.pr ? ` and GitHub checks for PR #${record.pr}` : '',
		record.head ? ` at ${record.head}` : '',
		record.github_run ? ` (${record.github_run})` : ''
	].join('');
	const suffix = alertSuffix(record.verification_only === 1, detail);
	return `Detached verification for item ${record.item_id.slice(0, 6)} is ${detail}: ${checks}. Owner: ${record.owner}. ${suffix}`;
}

function alertSuffix(verificationOnly: boolean, detail: string): string {
	if (detail === 'ready')
		return verificationOnly
			? 'Item resumed with the verification result for its owner; no merge authority.'
			: 'Item resumed to wake the merge owner.';
	const blocked =
		'Item stays blocked; check the shared request and PR, then update the blocker or relaunch the owner. Never relaunch or land a failed or superseded head.';
	return verificationOnly ? `Verification-only handoff (no merge authority). ${blocked}` : blocked;
}

export interface DetachedCheckStatePatch {
	state: DetachedCheckRecord['state'];
	at: number;
	head?: string | null;
	githubRun?: string | null;
	wakeupKey?: string | null;
}

export function updateDetachedCheckState(
	store: TrackerPersistenceService,
	record: DetachedCheckRecord,
	patch: DetachedCheckStatePatch
): void {
	store.database
		.prepare(
			`UPDATE tracker_detached_checks SET state = ?, head = coalesce(?, head),
			github_run = coalesce(?, github_run), last_wakeup_key = coalesce(?, last_wakeup_key),
			updated_at = ? WHERE item_id = ?`
		)
		.run(
			patch.state,
			patch.head ?? null,
			patch.githubRun ?? null,
			patch.wakeupKey ?? null,
			patch.at,
			record.item_id
		);
}
