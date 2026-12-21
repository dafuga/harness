import { expect, test } from 'vitest';
import { appGate } from '../../../src/utils/development-tooling/appBuild';
test('an absent layout reference blocks a live run before model or landing', () => {
	const { blockers } = appGate(process.cwd(), ['PlansPage'], () => {
		throw Error('missing crop');
	});
	expect(blockers.some((s) => s.includes('AppShell-plans-default-phone'))).toBe(true);
});
test('pages without an approved build reference build against the prototype crops', () => {
	const gate = appGate(
		process.cwd(),
		['PlansPage'],
		() => ({}) as never,
		() => undefined
	);
	expect(gate.blockers).toEqual([]);
	expect(gate.pendingReferences).toContain('page-PlansPage-default-phone');
	expect(gate.pendingReferences).toContain('component-AppShell-plans-default-desktop');
});
