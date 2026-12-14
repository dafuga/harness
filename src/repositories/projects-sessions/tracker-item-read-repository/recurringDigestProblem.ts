// @harness-uid u_xba7ieg4je
import type { TrackerDigestItem, TrackerItemRow } from '../TrackerItemReadRepository.types';
import type { StoredRecurringResult, TrackerRecurringProblem } from './buildTrackerDigest.types';
import { stampTrackerTime } from './stampTrackerTime';

/** Summarize an unresolved missed or failed run in the recurring item's time zone. */
export function recurringDigestProblem(
	row: TrackerItemRow,
	every: string,
	item: TrackerDigestItem,
	timeZone: string
): TrackerRecurringProblem | null {
	const result = recurringResult(row.last_result);
	const missed = unresolvedMiss(row.missed, result);
	const failed = currentFailure(row.occurrence, result);
	if (!missed && !failed) return null;
	const occurrenceZone = row.every_tz === '' ? null : row.every_tz;
	const displayZone = occurrenceZone ?? timeZone;
	return {
		...item,
		every,
		every_tz: occurrenceZone ?? 'Europe/Lisbon',
		missed,
		missed_local: missed ? stampTrackerTime(Date.parse(missed), displayZone) : null,
		failed,
		failed_local: failed ? stampTrackerTime(Date.parse(failed.occurrence), displayZone) : null
	};
}

function unresolvedMiss(
	missed: string | null,
	result: StoredRecurringResult | null
): string | null {
	if (!missed) return null;
	if (result?.status === 'done' && result.occurrence && result.occurrence > missed) return null;
	return missed;
}

function currentFailure(
	occurrence: string | null,
	result: StoredRecurringResult | null
): TrackerRecurringProblem['failed'] {
	if (result?.status !== 'failed' || result.occurrence !== occurrence) return null;
	const note = result.note === '' ? null : (result.note ?? null);
	return { occurrence: result.occurrence, note };
}

function recurringResult(raw: string | null): StoredRecurringResult | null {
	try {
		return raw ? JSON.parse(raw) : null;
	} catch {
		return null;
	}
}
