import { expect, test } from 'vitest';
import { runWithDesignMatchLoop } from '../src/commands/development-tooling/build-command/designMatchLoop';
import type {
	FactoryRunStepReceipt,
	FactoryRunStepSpec
} from '../src/commands/development-tooling/factory-command/factoryRun.types';

const cropRecord = (matchPercent: number) => ({
	cropId: 'component-TaskCard-default-phone',
	state: 'default',
	viewport: 'phone',
	referenceFile: 'reference-crops/component-TaskCard-default-phone.png',
	referenceSha256: 'a'.repeat(64),
	targetPercent: 90,
	matchPercent,
	exactMatch: matchPercent === 100,
	perceptualMatchPercent: matchPercent,
	offsetX: 0,
	offsetY: 0,
	passed: matchPercent >= 90,
	result: { passed: matchPercent >= 90 }
});
const summary = (matchPercent: number) => ({
	targetPercent: 90,
	passed: matchPercent >= 90,
	minMatchPercent: matchPercent,
	comparisons: [cropRecord(matchPercent)]
});

function loopHarness(minMatches: number[], bagExtra: Record<string, unknown> = {}) {
	const bag: Record<string, unknown> = { designTarget: 90, designMaxRounds: 3, ...bagExtra };
	const receipts: FactoryRunStepReceipt[] = [];
	const calls: string[] = [];
	const feedbackSeen: string[] = [];
	let eyeCalls = 0;
	const step = {
		id: 'test-part-and-eye-review',
		kind: 'ai',
		fixLoop: { maxRounds: 3, exitCheck: 'design-match-target' }
	} as unknown as FactoryRunStepSpec;
	const outputsFor = (id: string) => {
		if (id === 'code-part') return { 'ui-part-code': 'code-' + calls.length };
		if (id === 'run-module-unit-tests') return { 'module-test-result': { passed: true } };
		const match = minMatches[Math.min(eyeCalls++, minMatches.length - 1)] ?? 0;
		return { 'part-review-result': { passed: true, designMatch: summary(match) } };
	};
	const runStep = async (id: string) => {
		calls.push(id);
		const outputs = outputsFor(id);
		Object.assign(bag, outputs);
		const receipt: FactoryRunStepReceipt = {
			stepId: id,
			status: 'passed',
			attempts: 1,
			costUsd: 0,
			outputs: Object.keys(outputs)
		};
		receipts.push(receipt);
		if (id === 'code-part') feedbackSeen.push(String(bag['design-match-feedback'] ?? ''));
		return { receipt, outputs };
	};
	return { bag, receipts, calls, feedbackSeen, step, runStep };
}

test('host loop passes through when the first review already meets the target', async () => {
	const h = loopHarness([96]);
	const stop = await runWithDesignMatchLoop({
		factoryName: 'UIBuildFactory',
		bag: h.bag,
		step: h.step,
		receipts: h.receipts,
		runStep: h.runStep
	});
	expect(stop).toBe(false);
	expect(h.calls).toEqual(['test-part-and-eye-review']);
});

test('host loop feeds below-target diffs to code-part and repeats until the target is met', async () => {
	const h = loopHarness([62, 95]);
	const stop = await runWithDesignMatchLoop({
		factoryName: 'UIBuildFactory',
		bag: h.bag,
		step: h.step,
		receipts: h.receipts,
		runStep: h.runStep
	});
	expect(stop).toBe(false);
	expect(h.calls).toEqual([
		'test-part-and-eye-review',
		'code-part',
		'run-module-unit-tests',
		'test-part-and-eye-review'
	]);
	expect(h.feedbackSeen[0]).toContain('component-TaskCard-default-phone');
	expect(h.feedbackSeen[0]).toContain('62%');
	expect(h.feedbackSeen[0]).toContain('reference-crops/component-TaskCard-default-phone.png');
});

test('host loop stops at max rounds below target with DESIGN_MATCH_BELOW_TARGET', async () => {
	const h = loopHarness([40, 55, 70]);
	const stop = await runWithDesignMatchLoop({
		factoryName: 'UIBuildFactory',
		bag: h.bag,
		step: h.step,
		receipts: h.receipts,
		runStep: h.runStep
	});
	expect(stop).toBe(true);
	expect(h.calls.filter((c) => c === 'code-part')).toHaveLength(2);
	expect(h.calls.filter((c) => c === 'test-part-and-eye-review')).toHaveLength(3);
	const failed = h.receipts.find((r) => r.errorCode === 'DESIGN_MATCH_BELOW_TARGET');
	expect(failed).toMatchObject({ stepId: 'test-part-and-eye-review', status: 'failed' });
	expect(failed?.error).toContain('70%');
});

test('host loop is a pass-through without designMatch or for other factories', async () => {
	const h = loopHarness([10]);
	h.bag = { designTarget: 90 };
	const runStep = async (id: string) => {
		const outputs = { 'part-review-result': { passed: true } };
		Object.assign(h.bag, outputs);
		const receipt: FactoryRunStepReceipt = {
			stepId: id,
			status: 'passed',
			attempts: 1,
			costUsd: 0,
			outputs: Object.keys(outputs)
		};
		h.receipts.push(receipt);
		return { receipt, outputs };
	};
	const stop = await runWithDesignMatchLoop({
		factoryName: 'UIBuildFactory',
		bag: h.bag,
		step: h.step,
		receipts: h.receipts,
		runStep
	});
	expect(stop).toBe(false);
	const other = loopHarness([10]);
	expect(
		await runWithDesignMatchLoop({
			factoryName: 'UIDesignFactory',
			bag: other.bag,
			step: other.step,
			receipts: other.receipts,
			runStep: other.runStep
		})
	).toBe(false);
	expect(other.calls).toEqual(['test-part-and-eye-review']);
});
