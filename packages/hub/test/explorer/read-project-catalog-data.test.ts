import { describe, expect, test } from 'vitest';
import { readLiveProjectParts } from '../../src/lib/explorer/readLiveProjectParts';

describe('readLiveProjectParts catalog data (Round Two)', () => {
	const snapshot = readLiveProjectParts();

	test('computes transitive pageConsumers for components and factories', () => {
		const multiPage = snapshot.components.filter((comp) => (comp.pageConsumers?.length ?? 0) >= 2);
		expect(multiPage.length).toBeGreaterThan(0);
		expect(snapshot.summary?.components).toBe(snapshot.counts.components);
		expect(snapshot.summary?.usedOnMultiplePages).toBe(multiPage.length);
	});

	test('reads real shared factory modules and design steps', () => {
		const shared = snapshot.modules?.shared ?? [];
		expect(shared.length).toBeGreaterThan(0);
		const checkAccess = shared.find((mod) => mod.name === 'check-access');
		expect(checkAccess?.usedBy.length).toBeGreaterThan(0);
		expect((snapshot.modules?.designSteps ?? []).length).toBeGreaterThan(0);
		expect(snapshot.summary?.sharedModules).toBe(shared.length);
	});

	test('leaves unclassified per-step module splits as null rather than 0', () => {
		const summary = snapshot.summary;
		expect(summary?.designSteps).toBeGreaterThan(0);
		expect(summary?.totalModules).toBeNull();
		expect(summary?.stepsUsingShared).toBeNull();
		expect(summary?.ownSteps).toBeNull();
	});

	test('reads real non-UI code units from the unit registry', () => {
		const code = snapshot.code ?? [];
		expect(code.length).toBeGreaterThan(100);
		const kinds = new Set(code.map((item) => item.kind));
		expect(kinds.has('Functions')).toBe(true);
		expect(kinds.has('Services')).toBe(true);
		expect(kinds.has('Models')).toBe(true);
		expect(kinds.has('Configs')).toBe(true);
		expect(kinds.has('APIs')).toBe(true);
	});
});
