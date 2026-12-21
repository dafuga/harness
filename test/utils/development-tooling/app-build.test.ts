import { expect, test } from 'vitest';
import { appGate } from '../../../src/utils/development-tooling/appBuild';
test('an absent layout reference blocks a live run before model or landing', () => {
	const blockers = appGate(process.cwd(), ['PlansPage'], () => {
		throw Error('missing crop');
	});
	expect(blockers.some((s) => s.includes('AppShell-plans-default-phone'))).toBe(true);
});
