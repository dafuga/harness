// @harness-uid u_degywknt54
import type { HomeQuotaUsage } from '$reports/lib/projects-sessions/hub-home/homeQuotaUsage.types';
import type {
	QuotaUsageTotal,
	QuotaUsageWindow
} from '../../../../../../src/utils/projects-sessions/trackerQuotaUsage.types';
import type { HubUsageRow } from './hubUsageRows.types';

const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });

/** Model and top-consumer rows of one window, each with its estimated share of that window. */
export function hubUsageRows(window: QuotaUsageWindow, titles: ReadonlyMap<string, string>) {
	const weight = window.models.reduce((sum, row) => sum + row.weight, 0);
	const shown = (row: QuotaUsageTotal, id: string, name: string) => ({
		id,
		name,
		tokens: `${compact.format(row.tokens)} tokens`,
		...share(row.weight, weight, row.unpricedTokens)
	});
	return {
		models: window.models.map((row): HubUsageRow => shown(row, row.model, row.model)),
		consumers: window.consumers.map((row): HubUsageRow => {
			const id = row.itemId ?? row.session;
			const short = id.slice(0, 6);
			const name = row.itemId
				? (titles.get(row.itemId) ?? `Task ${short}`)
				: `Session ${short}, no task`;
			return shown(row, id, name);
		})
	};
}

function share(part: number, whole: number, unpriced: number) {
	if (!part || !whole) return { share: unpriced ? 'No price' : '0%', fill: 0 };
	const percent = (part / whole) * 100;
	return { share: percent < 1 ? '<1%' : `${Math.round(percent)}%`, fill: percent };
}

/** Which computers the totals include, in words; the others are named so a gap is never silent. */
export function hubUsageCoverage(coverage: HomeQuotaUsage['coverage']) {
	const names = (state: HomeQuotaUsage['coverage'][number]['state']) =>
		coverage.filter((entry) => entry.state === state).map((entry) => entry.node);
	const parts: [string, string[]][] = [
		['Counted', names('recent')],
		['Not counted, last reading is over 10 minutes old', names('stale')],
		['Not counted, no reading', names('unavailable')]
	];
	return parts.flatMap(([label, nodes]) =>
		nodes.length ? [`${label}: ${nodes.join(', ')}.`] : []
	);
}
