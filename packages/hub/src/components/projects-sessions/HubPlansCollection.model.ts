// @harness-uid u_57zxel7l6q
import { collection } from '../../../../engine/src/lib/development-tooling/collection';
import spec from '../../../../../designs/engine-pages/plans.json';
import type { HomePlan } from '../../../../reports/src/lib/projects-sessions/hub-home/hubHome.types';

export const plansCollection = collection(spec, ['plans', 'agents', 'maps']);
// Only the owner session already authenticated by Hub receives these capabilities.
// Neither the page nor the browser request can issue grants.
export function workspaceReader(actor?: string, owner?: string) {
	if (!actor || !owner) return null;
	return { actor, owner, workspace: 'plans', grants: ['plans:read', 'plans:detail'] };
}
export function visiblePlans(
	reader: ReturnType<typeof workspaceReader>,
	plans: readonly HomePlan[]
) {
	return plansCollection.rows(reader, plans).map((row) => {
		if (
			!row.id ||
			row.title === undefined ||
			row.project === undefined ||
			!row.state ||
			!row.updatedAt ||
			row.total === undefined ||
			row.done === undefined ||
			!Array.isArray(row.steps)
		)
			throw Error('Missing required plan field');
		return row as HomePlan;
	});
}
