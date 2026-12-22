// Trusted project bindings. The engine never imports a path or evaluates code from the test JSON.
import { z } from 'zod';
import { readFileSync } from 'node:fs';
import {
	FactoryFailure,
	flowAdapter,
	testFactories,
	type FactoryAdapter
} from '../packages/engine/src/testing';
import { executeReadPlans } from '../output/built-factories/PlansFactory/steps/read-plans/read-plans';
import { executeFormatPlanSummaryCards } from '../output/built-factories/PlansFactory/steps/format-plan-summary-cards/format-plan-summary-cards';
import { executeLoadPlanDetail } from '../output/built-factories/PlansFactory/steps/load-plan-detail/load-plan-detail';
import { executeHandlePlanStates } from '../output/built-factories/PlansFactory/steps/handle-plan-states/handle-plan-states';
import { initial, primary, mockSession, interactive, install, baseFields } from './eventSpike';
import type { defaultPlan } from './buildSpike';

type Page = ReturnType<typeof defaultPlan>;
const button = z.strictObject({
	control: z.literal(primary),
	server: z.boolean().optional(),
	fixture: z.enum(['device', 'value']).optional()
});
function preference(actions: Page['actions']): FactoryAdapter {
	return (input, actor, effects) => {
		const { control, server, fixture } = button.parse(input);
		if (!['owner', 'guest'].includes(actor)) throw Error('Unknown fixture');
		const session = actor === 'owner' ? mockSession : null;
		// Boundary scenarios are independent of the page's chosen default transport.
		const local = fixture === 'device';
		const fields = fixture
			? baseFields.map((f) => ({ ...f, location: local ? ('client' as const) : f.location }))
			: actions.policies;
		const bindings = fixture
			? {
					[primary]: {
						...initial,
						save: !local,
						sendValue: !local,
						serverClick: local ? 'none' : initial.serverClick,
						serverChange: local ? 'none' : initial.serverChange
					}
				}
			: actions.bindings;
		if (server) {
			const service = install(bindings, fields, undefined, effects);
			try {
				return service.request(
					{ operation: 'plans.preference', control, id: '1', revision: 0 },
					session
				);
			} catch (error) {
				if (error instanceof Error && error.message === 'Refused')
					throw new FactoryFailure('PermissionDenied');
				throw error;
			}
		}
		const result = interactive(bindings, session, fields, undefined, effects).press(control);
		return {
			local: result.view.waitingOnly,
			stored: result.server.user.waitingOnly ?? null,
			revision: result.server.revision,
			clicks: result.clicks,
			receipts: result.server.receipts,
			history: result.server.history
		};
	};
}
export async function checkPageFactories(
	page: Pick<Page, 'factoryTests'> & Partial<Pick<Page, 'actions'>>
) {
	const definition = JSON.parse(
		readFileSync('designs/factories/PlansFactory/factory.json', 'utf8')
	);
	const run = flowAdapter(
		definition,
		'supply-plans-views',
		{
			'read-plans': executeReadPlans,
			'format-plan-summary-cards': executeFormatPlanSummaryCards,
			'load-plan-detail': executeLoadPlanDetail,
			'handle-plan-states': (input, _actor, effects) =>
				executeHandlePlanStates(input, {
					plans: async (action, payload) => {
						effects.request({ action, payload });
						throw Error('Unexpected external request');
					}
				})
		},
		'plan-state'
	);
	const plans: FactoryAdapter = async (input, actor, effects) => {
		if (actor !== 'owner') throw Error('Unknown fixture');
		try {
			const { id, title, state, totalPlans, progressPercent } = (await run(
				input,
				actor,
				effects
			)) as Record<string, unknown>;
			return { id, title, state, totalPlans, progressPercent };
		} catch (error) {
			const code = (error as { code?: string })?.code;
			if (code === 'PLAN_UNAVAILABLE' || code === 'EMPTY_PLANS') throw new FactoryFailure(code);
			throw error;
		}
	};
	return testFactories(page.factoryTests, {
		PlansFactory: plans,
		...(page.actions ? { PreferenceFactory: preference(page.actions) } : {})
	});
}
