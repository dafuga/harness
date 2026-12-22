import { collection } from '../../../../engine/src/collection';
import spec from '../../../../../designs/engine-pages/plans.json';
import { planCards } from '../../../../reports/src/lib/projects-sessions/hub-home/PlansFactory';

type Inputs = {
	plans: Parameters<typeof planCards>[0];
	agents: Parameters<typeof planCards>[1];
	maps: Parameters<typeof planCards>[2];
};

// The host supplies a single account's snapshot. No fixture, cache or second request here.
export const plansCollection = collection(
	spec,
	{
		PlansFactory: ({ plans, agents, maps }: Inputs) => planCards(plans, agents, maps)
	},
	['plans', 'agents', 'maps']
);
