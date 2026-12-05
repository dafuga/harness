import { expect, test } from 'vitest';
import {
	mockDesignModel,
	mockDesignTracker
} from '../../../src/commands/development-tooling/build-command/designDrawMock';
import { drawPageDesign } from '../../../src/commands/development-tooling/build-command/designPageDraw';
import { withTempDir } from '../../support/temporary';
import { commands } from './designPageDrawFixture';

function meteredMockModel(costPerCallUsd: number) {
	const base = mockDesignModel('success');
	let calls = 0;
	const model: typeof base = async (cwd, request) => {
		calls += 1;
		const reply = await base(cwd, request);
		return { ...reply, costUsd: costPerCallUsd };
	};
	return { model, callCount: () => calls };
}

test(
	'a page design whose spend crosses $2 stops the run and raises exactly one CoS question',
	() =>
		withTempDir('design-spend-cap-over-', async (root) => {
			const tracker = mockDesignTracker();
			const { model, callCount } = meteredMockModel(0.75);
			const receipt = await drawPageDesign(
				root,
				'Pilot',
				{},
				{
					call: tracker.call,
					publisher: { preflight: async () => {}, publish: async () => ({ commit: 'm', branch: 'MOCK', repository: 'https://github.com/dafuga/harness' }) },
					model,
					compareReferences: false,
					mock: 'MOCK: metered stand-in; no model called, USD 0.'
				}
			);
			expect(receipt.status).toBe('blocked');
			expect(receipt.costUsd).toBeCloseTo(2.25);
			expect(callCount()).toBe(3);
			expect(receipt.review).toBeUndefined();
			expect(commands(tracker.calls, 'artifact')).toEqual([]);
			const flags = commands(tracker.calls, 'flag');
			expect(flags).toHaveLength(1);
			expect(flags[0][2]).toContain('$2');
		}),
	90_000
);

test(
	'a page design under the $2 cap is not stopped',
	() =>
		withTempDir('design-spend-cap-under-', async (root) => {
			const tracker = mockDesignTracker();
			const { model, callCount } = meteredMockModel(0.4);
			const receipt = await drawPageDesign(
				root,
				'Pilot',
				{},
				{
					call: tracker.call,
					publisher: { preflight: async () => {}, publish: async () => ({ commit: 'm', branch: 'MOCK', repository: 'https://github.com/dafuga/harness' }) },
					model,
					compareReferences: false,
					mock: 'MOCK: metered stand-in; no model called, USD 0.'
				}
			);
			expect(receipt.status).toBe('review');
			expect(receipt.costUsd).toBeCloseTo(1.6);
			expect(callCount()).toBe(4);
			const flags = commands(tracker.calls, 'flag');
			expect(flags).toHaveLength(1);
			expect(receipt.review?.question).toMatch(/^Review the design \([0-9a-f]{12}\)\?$/);
		}),
	90_000
);
