// @harness-uid u_bl6xl2h4a3
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { trackerNucExcludedTerms } from '../tracker-machine-service/trackerLaunchPlacement';

export function trackerNucJournalScope(store: TrackerPersistenceService) {
	const excluded = trackerNucExcludedTerms();
	const current = store.database.prepare(
		`SELECT auto, coalesce(launch_target, computer) AS target FROM items WHERE id = ? AND lower(coalesce(project, agent)) = 'harness'
		 AND coalesce(sensitive, 0) <> 1 AND repo IS NULL`
	);
	const history = store.database.prepare(
		'SELECT fields, actor FROM ops WHERE item_id = ? ORDER BY hlc'
	);
	return (id: string, token?: string): boolean => {
		const item = current.get(id) as { auto: string | null; target: string | null } | undefined;
		if (!excluded.length || !item) return false;
		if (token !== undefined && (token !== item.auto || item.target !== 'dcnuc3')) return false;
		const rows = history.all(id) as { fields: string; actor: string | null }[];
		const origin = rows[0] && (JSON.parse(rows[0].fields) as Record<string, unknown>);
		if (!origin || !harnessProject(origin.project ?? origin.agent)) return false;
		// Once any historical operation falls outside the scope, do not replay this item.
		return rows.every(({ fields, actor }) => {
			const change = JSON.parse(fields) as Record<string, unknown>;
			return (
				(change.project == null || harnessProject(change.project)) &&
				(change.agent == null || harnessProject(change.agent)) &&
				Number(change.sensitive) !== 1 &&
				change.repo == null &&
				!excluded.some((term) => JSON.stringify([change, actor]).toLowerCase().includes(term))
			);
		});
	};
}

function harnessProject(value: unknown): boolean {
	return typeof value === 'string' && value.toLowerCase() === 'harness';
}
