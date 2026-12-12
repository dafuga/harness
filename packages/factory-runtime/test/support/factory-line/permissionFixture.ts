import {
	FactoryLineRunner,
	MemoryFactoryGrantStore,
	MemoryFactoryLimitCounter
} from '../../../src/index';
import type {
	FactoryActionAdapter,
	FactoryActionAudit,
	FactoryGrant,
	FactoryPermissionOptions,
	FactoryStepImplementation
} from '../../../src/index';
import { FakeClock } from './fakeClock';
import { lineSpec } from './lineSpec';

export const sms = { action: 'text', target: 'guardian' };

export function permissionFixture() {
	const clock = new FakeClock();
	const spec = lineSpec([{ id: 'send', outsideActions: ['text'], failurePolicy: 'retry:2' }]);
	spec.context.environment = 'test';
	spec.permissions = [{ action: 'text', scope: 'family', limits: { maxPerDay: 6 } }];
	const grant: FactoryGrant = {
		...sms,
		id: 'consent',
		app: 'test',
		actsFor: 'tester',
		environment: 'test',
		factory: spec.name,
		scope: 'family',
		limits: { maxPerDay: 3 }
	};
	const grants = new MemoryFactoryGrantStore();
	grants.put(grant);
	const audit: FactoryActionAudit[] = [];
	const calls: unknown[] = [];
	const adapter: FactoryActionAdapter = {
		...sms,
		scope: 'family',
		costUsd: 0.1,
		async execute(input) {
			calls.push(input);
			return 'sent';
		}
	};
	const permissions: FactoryPermissionOptions = {
		grants,
		counter: new MemoryFactoryLimitCounter(),
		adapters: [adapter],
		audit: (entry) => void audit.push(entry)
	};
	const send: FactoryStepImplementation = async ({ actions }) => {
		await actions.request(sms);
	};
	const runner = (implementation = send) =>
		new FactoryLineRunner({
			spec,
			clock,
			permissions,
			steps: { send: implementation, tool: () => undefined }
		});
	return { clock, spec, grant, grants, audit, calls, adapter, permissions, runner };
}
