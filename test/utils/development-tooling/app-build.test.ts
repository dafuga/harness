import { expect, test } from 'vitest';
import { appGate } from '../../../src/utils/development-tooling/appBuild';
import { appSlots, availableMemory } from '../../../src/utils/development-tooling/appBuildWorker';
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
test('Linux page slots count reclaimable cache through MemAvailable', () => {
	const meminfo = () =>
		'MemTotal:       65708000 kB\nMemFree:        11240504 kB\nMemAvailable:   51042952 kB\n';
	const free = availableMemory('linux', meminfo) / 2 ** 30;
	expect(free).toBeGreaterThan(48);
	expect(appSlots('linux', free, 62.66, 8)).toBe(6);
	expect(availableMemory('linux', () => '')).toBeGreaterThan(0);
});
