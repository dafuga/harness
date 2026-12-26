// @harness-uid u_fsox5s2njk
import type { TrackerScheduleFields } from './trackerScheduleHold.types';

export const manualIntakeReason = 'External intake requires an explicit launch';

/** @pure Read the permanent opt-out or active operator pause from the scheduling journal fields. */
export function trackerScheduleHold(row: TrackerScheduleFields, now = 0) {
	void now;
	if (Number(row.schedule_never) === 1) return { reason: 'Never auto-launch', until: null };
	if (Number(row.schedule_off) !== 1) return null;
	const clocks = JSON.parse(row.clocks) as Record<string, string>;
	if (row.legacy_adapter_manual || row.schedule_hold_reason === manualIntakeReason)
		return { reason: manualIntakeReason, until: null };
	const reason =
		row.schedule_hold_reason &&
		(!clocks.schedule_off || (clocks.schedule_hold_reason ?? '') >= clocks.schedule_off)
			? row.schedule_hold_reason
			: 'Legacy automatic launch pause';
	return { reason, until: null };
}

export function describeTrackerScheduleHold({
	reason,
	until
}: {
	reason: string;
	until: string | null;
}) {
	return until ? `${reason} until ${until}` : reason;
}
