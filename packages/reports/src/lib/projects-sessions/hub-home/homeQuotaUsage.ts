// @harness-uid u_2lgq7gikub
import type {
	FleetQuotaUsageEntry,
	QuotaUsageTotal,
	QuotaUsageWindow
} from '../../../../../../src/utils/projects-sessions/trackerQuotaUsage.types';
import type { HomeQuotaUsage } from './homeQuotaUsage.types';

const freshness = 10 * 60_000;
// Another computer's clock may run ahead of the viewer's.
const clockSkew = 5 * 60_000;
const expectedNodes = ['daniel-primary-mbp', 'harbor-mbp-2', 'dcnuc3'];

export function homeQuotaUsage(
	entries: readonly FleetQuotaUsageEntry[],
	now: number
): HomeQuotaUsage {
	const newest = new Map<string, FleetQuotaUsageEntry>();
	for (const entry of entries) {
		const known = newest.get(entry.node);
		if (entry.usage.at <= now + clockSkew && (!known || known.usage.at < entry.usage.at))
			newest.set(entry.node, entry);
	}
	const reports = [...newest.values()];
	const recent = reports.filter(({ usage }) => now - usage.at <= freshness);
	const nodes = new Set([...expectedNodes, ...newest.keys()]);
	const escalations = recent
		.flatMap(({ usage }) => usage.escalations ?? [])
		.sort((a, b) => b.at - a.at)
		.slice(0, 50);
	return {
		reports,
		coverage: [...nodes].map((node) => {
			const usage = newest.get(node)?.usage;
			const sources = usage?.sources ?? [];
			if (!usage || !sources.length) return { node, state: 'unavailable', sources };
			return { node, state: now - usage.at > freshness ? 'stale' : 'recent', sources };
		}),
		hour: mergeWindow(recent.map(({ usage }) => usage.hour)),
		day: mergeWindow(recent.map(({ usage }) => usage.day)),
		...(escalations.length > 0 && { escalations })
	};
}

function mergeWindow(windows: readonly QuotaUsageWindow[]): QuotaUsageWindow {
	return {
		models: mergeRows(
			windows.flatMap(({ models }) => models),
			(row) => row.model
		),
		consumers: mergeRows(
			windows.flatMap(({ consumers }) => consumers),
			// One row per task; work outside a task stays one row per session.
			(row) => row.itemId ?? row.session
		).slice(0, 5),
		...(windows.some((window) => window.consumerListTruncated) && {
			consumerListTruncated: true as const
		})
	};
}

function mergeRows<T extends QuotaUsageTotal>(
	rows: readonly T[],
	identity: (row: T) => string
): T[] {
	const totals = new Map<string, T>();
	for (const row of rows) {
		const key = identity(row);
		const previous = totals.get(key);
		totals.set(
			key,
			previous
				? {
						...row,
						tokens: previous.tokens + row.tokens,
						weight: previous.weight + row.weight,
						unpricedTokens: previous.unpricedTokens + row.unpricedTokens
					}
				: row
		);
	}
	return [...totals.values()].sort((a, b) => b.weight - a.weight || b.tokens - a.tokens);
}
