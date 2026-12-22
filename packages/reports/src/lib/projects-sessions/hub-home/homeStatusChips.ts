import type { HomeStatusChip } from './HomeFactory.types';

/** @pure Formats a quiet or low-balance quota chip without account labels. */
export function buildHomeQuotaChip(
	quotaLeft: number | null | undefined,
	missingLabel = 'Quota unavailable'
): HomeStatusChip {
	if (typeof quotaLeft !== 'number' || !Number.isFinite(quotaLeft)) {
		const unavailable = missingLabel === 'Quota unavailable';
		return {
			id: 'quota',
			label: missingLabel,
			tone: 'quiet',
			state: unavailable ? 'unavailable' : 'within-quota'
		};
	}
	const rounded = Math.max(0, Math.min(100, Math.round(quotaLeft)));
	return {
		id: 'quota',
		label: `${rounded}% quota remaining`,
		tone: rounded < 20 ? 'attention' : 'quiet',
		state: rounded < 20 ? 'low' : 'within-quota',
		count: rounded
	};
}
