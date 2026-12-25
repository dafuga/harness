// @harness-uid u_kqvmfcicra
// Trusted project bindings. The engine never imports a path or evaluates code from the test JSON.
import { z } from 'zod';
import { FactoryFailure, testFactories, type FactoryAdapter } from '../packages/engine/src/lib/development-tooling/testing';
import { initial, primary, mockSession, interactive, install, baseFields } from './DesignFactory.event';
import type { defaultPlan } from './UIBuildFactory.build';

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
export async function checkPageFactories(page: Pick<Page, 'factoryTests' | 'actions'>) {
	return testFactories(page.factoryTests, { PreferenceFactory: preference(page.actions) });
}
