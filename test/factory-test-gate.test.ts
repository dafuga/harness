import { expect, it } from 'vitest';
import type { UnitJob } from '../scripts/shared-checks/checkUnitProtocol.types';
import { lightJobs } from '../scripts/shared-checks/TestFactory/checkUnitLight';

const job = (id: string, testFile?: string, extra: object = {}) =>
	({ id, testFile, ...extra }) as unknown as UnitJob;

it('keeps pictures, factory steps, module and whole-line tests, checks and the safety set', () => {
	const jobs = [
		job('page-shot', undefined, { shot: {} }),
		job('factory-step', undefined, { factory: 'X' }),
		job('example'),
		job('whole-line', 'packages/hub/test/factories/apps-factory.test.ts'),
		job('module', 'packages/factory-runtime/test/module-respond.test.ts'),
		job('tokens', 'packages/reports/test/config/shared-primitives/app-style-tokens.test.ts'),
		job('architecture', 'test/hub-architecture.test.ts'),
		job('listed', 'test/services/accounts-access/vault-broker.test.ts'),
		job('old', 'test/services/unit-index.test.ts'),
		job('old-package', 'packages/reports/test/components/vault-page.test.ts')
	];
	const safety = ['test/services/accounts-access/vault-broker.test.ts'];
	expect(lightJobs(jobs, safety).map((kept) => kept.id)).toEqual([
		'page-shot',
		'factory-step',
		'whole-line',
		'module',
		'tokens',
		'architecture',
		'listed'
	]);
});
