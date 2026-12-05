import { expect, test } from 'vitest';
import {
	mockDesignModel,
	mockDesignTracker
} from '../../../src/commands/development-tooling/build-command/designDrawMock';
import { drawPageDesign } from '../../../src/commands/development-tooling/build-command/designPageDraw';
import { withTempDir } from '../../support/temporary';
import { commands } from './designPageDrawFixture';

function meteredMockModel(costPerCallUsd: number | number[]) {
	const base = mockDesignModel('success');
	let calls = 0;
	const model: typeof base = async (cwd, request) => {
		const costUsd = Array.isArray(costPerCallUsd) ? (costPerCallUsd[calls] ?? 0) : costPerCallUsd;
		calls += 1;
		const reply = await base(cwd, request);
		return { ...reply, costUsd };
	};
	return { model, callCount: () => calls };
}

const publisher = {
	preflight: async () => {},
	publish: async () => ({
		commit: 'm',
		branch: 'MOCK',
		repository: 'https://github.com/dafuga/harness'
	})
};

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
					publisher: {
						preflight: async () => {},
						publish: async () => ({
							commit: 'm',
							branch: 'MOCK',
							repository: 'https://github.com/dafuga/harness'
						})
					},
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
					publisher: {
						preflight: async () => {},
						publish: async () => ({
							commit: 'm',
							branch: 'MOCK',
							repository: 'https://github.com/dafuga/harness'
						})
					},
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

test(
	'a page design whose IEEE-754 sum equals $2.00 is not falsely stopped as over cap',
	() =>
		withTempDir('design-spend-cap-exact-', async (root) => {
			const tracker = mockDesignTracker();
			const { model, callCount } = meteredMockModel([0.4, 0.8, 0.6, 0.2]);
			const receipt = await drawPageDesign(
				root,
				'Pilot',
				{},
				{
					call: tracker.call,
					publisher,
					model,
					compareReferences: false,
					mock: 'MOCK: metered stand-in; no model called, USD 0.'
				}
			);
			expect(receipt.status).toBe('review');
			expect(receipt.costUsd).toBeCloseTo(2);
			expect(callCount()).toBe(4);
		}),
	90_000
);

test(
	'a page design whose prior calls reach $2.00 within float drift stops before a tiny next budget',
	() =>
		withTempDir('design-spend-cap-drift-', async (root) => {
			const tracker = mockDesignTracker();
			const { model, callCount } = meteredMockModel([0.7, 0.6, 0.7, 0.1]);
			const receipt = await drawPageDesign(
				root,
				'Pilot',
				{},
				{
					call: tracker.call,
					publisher,
					model,
					compareReferences: false,
					mock: 'MOCK: metered stand-in; no model called, USD 0.'
				}
			);
			expect(receipt.status).toBe('blocked');
			expect(callCount()).toBe(3);
			expect(receipt.failure?.title).toBe('Design spend cap reached: Pilot');
			expect(commands(tracker.calls, 'flag')).toHaveLength(1);
		}),
	90_000
);

test(
	'a model call stopped by error_max_budget_usd halts drawing immediately and asks CoS',
	() =>
		withTempDir('design-spend-cap-cli-', async (root) => {
			const tracker = mockDesignTracker(['Design spend cap reached: Pilot']);
			const base = mockDesignModel('success');
			let calls = 0;
			const receipt = await drawPageDesign(
				root,
				'Pilot',
				{},
				{
					call: tracker.call,
					publisher,
					model: async (cwd, request) => {
						calls += 1;
						if (calls === 1) return { ...(await base(cwd, request)), costUsd: 1.3 };
						(request as { onAdmitted?: (ms: number) => void }).onAdmitted?.(0);
						throw Object.assign(
							new Error('Claude did not produce a structured result (error_max_budget_usd).'),
							{ costUsd: 0.72, budgetExhausted: true }
						);
					},
					compareReferences: false,
					mock: 'MOCK: metered stand-in; no model called, USD 0.'
				}
			);
			expect(receipt.status).toBe('blocked');
			expect(calls).toBe(2);
			expect(receipt.costUsd).toBeCloseTo(2.02);
			expect(receipt.failure?.item).toBe('seeded1');
			expect(receipt.failure?.title).toBe('Design spend cap reached: Pilot');
			expect(commands(tracker.calls, 'add')).toEqual([]);
			expect(commands(tracker.calls, 'flag')).toHaveLength(1);
		}),
	90_000
);
