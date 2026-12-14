import { describe, expect, it } from 'vitest';
import { classifyDuplicateAlias } from '../src/commands/development-tooling/factory-command/factoryRunUiStateJudgeClassify';

describe('state judge identical-state classification symmetry', () => {
	it('classifies populated == escapeCloses as expected-same regardless of state order', () => {
		const states = [
			{
				name: 'populated',
				fixtureProps: { 'packages/reports/src/built/components/ChiefOfStaffWidget.svelte': { open: true } }
			},
			{
				name: 'escapeCloses',
				fixtureProps: { 'packages/reports/src/built/components/ChiefOfStaffWidget.svelte': { open: true } },
				reach: { clicks: [], action: { prop: 'onClose', outcome: 'resolves' as const } }
			}
		];
		const forward = classifyDuplicateAlias(
			{
				part: 'ChiefOfStaffWidget',
				state: 'escapeCloses',
				viewport: 'phone',
				sha256: 'abc',
				identicalTo: 'ChiefOfStaffWidget/populated/phone'
			},
			states
		);
		const reverse = classifyDuplicateAlias(
			{
				part: 'ChiefOfStaffWidget',
				state: 'populated',
				viewport: 'phone',
				sha256: 'abc',
				identicalTo: 'ChiefOfStaffWidget/escapeCloses/phone'
			},
			states
		);
		expect(forward.kind).toBe('expected-same');
		expect(reverse.kind).toBe('expected-same');
	});
});
