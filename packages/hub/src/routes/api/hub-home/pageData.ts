import { pageAccess } from '../../../../../engine/src/pageAccess';
import rules from '../../../../../../designs/page-access.json';
import {
	workspaceReader,
	visiblePlans,
	plansCollection
} from '../../../lib/projects-sessions/hubPlansCollection';
import type { HomeDeps } from './homePolicy.types';
import { readHomeSnapshot } from './homeStore';

const access = pageAccess(rules, [
	'overview',
	'incomplete',
	'agents',
	'openAsks',
	'reminders',
	'plans',
	'scheduled',
	'overdue',
	'providers',
	'projectDirectory',
	'providerPreference',
	'quotaUsage',
	'liveOverview'
]);
export async function readPage(page: string, actor: string, deps: HomeDeps) {
	const identity = { actor, owner: deps.ownerId?.trim() ?? '' };
	const reader = workspaceReader(actor, identity.owner);
	const permitted = access.authorize({ page }, identity);
	if (!permitted || (permitted.read.includes('plans') && !plansCollection.permits(reader)))
		return null;
	const result = await access.query({ page }, identity, async (owner) =>
		deps.bucket ? await readHomeSnapshot(deps.bucket, owner, deps.now) : null
	);
	if (result?.data?.plans) result.data.plans = visiblePlans(reader, result.data.plans);
	return result;
}
