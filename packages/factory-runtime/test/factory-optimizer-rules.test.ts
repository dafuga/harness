import { describe, expect, it } from 'vitest';
import { classifyFactoryStep } from '../src/workflows/factory-optimizer/classifyFactoryStep';
import { factoryOptimizerRules as rules } from '../src/workflows/factory-optimizer/factoryOptimizerRules';
import { judgeFactoryOptimization } from '../src/workflows/factory-optimizer/judgeFactoryOptimization';
import { measureFactoryStep } from '../src/workflows/factory-optimizer/measureFactoryStep';
import { nextFactoryRung } from '../src/workflows/factory-optimizer/nextFactoryRung';
import { aiStep, lineSpec } from './support/factory-line/lineSpec';
import {
	draftRun,
	haikuMax,
	haikuMedium,
	metrics,
	sonnetHigh,
	sonnetMedium,
	tried
} from './support/factory-optimizer/optimizerRecords';

function draftStep(rung = sonnetHigh) {
	const spec = lineSpec([aiStep('draft', 60_000)]);
	const step = spec.steps[0];
	if (step.kind !== 'ai') throw new Error('expected an AI step');
	return { ...step, ai: { ...step.ai, ...rung } };
}

describe('the ladder', () => {
	it('starts every AI step on Sonnet 5.5 high and walks down to Haiku max, one rung at a time', () => {
		expect(rules.ladder[0]).toEqual(sonnetHigh);
		expect(nextFactoryRung(sonnetHigh, 'draft', [], rules)).toEqual(sonnetMedium);
	});
	it('skips rungs the ledger already tried for this step, kept or reverted', () => {
		const ledger = [tried(sonnetMedium, 'reverted'), tried(haikuMax, 'reverted')];
		expect(nextFactoryRung(sonnetHigh, 'draft', [tried(sonnetMedium, 'reverted')], rules)).toEqual(
			haikuMax
		);
		expect(nextFactoryRung(sonnetHigh, 'draft', ledger, rules)).toBeUndefined();
		expect(nextFactoryRung(sonnetHigh, 'other', ledger, rules)).toEqual(sonnetMedium);
	});
	it('stops at the end of the ladder and for settings off the ladder', () => {
		expect(nextFactoryRung(haikuMax, 'draft', [], rules)).toBeUndefined();
		expect(rules.ladder).not.toContainEqual(haikuMedium);
		expect(
			nextFactoryRung({ model: 'claude-opus-5-5', effort: 'high' }, 'draft', [], rules)
		).toBeUndefined();
	});
});

describe('the keep/revert gate', () => {
	it('keeps a trial that passes every row and saves at least 10% cost', () => {
		expect(judgeFactoryOptimization(metrics(1, 0.1), metrics(1, 0.09), rules).keep).toBe(true);
	});
	it('reverts a 9% saving, a failed row, and a short trial', () => {
		expect(judgeFactoryOptimization(metrics(1, 0.1), metrics(1, 0.091), rules)).toMatchObject({
			keep: false
		});
		expect(judgeFactoryOptimization(metrics(1, 0.1), metrics(2 / 3, 0.01), rules).reason).toContain(
			'pass rate 67%'
		);
		expect(judgeFactoryOptimization(metrics(1, 0.1), metrics(1, 0.01, 1000, 2), rules).keep).toBe(
			false
		);
	});
	it('accepts a time saving when cost is unchanged', () => {
		expect(judgeFactoryOptimization(metrics(1, 0.1, 1000), metrics(1, 0.1, 800), rules).keep).toBe(
			true
		);
	});
});

describe('step status', () => {
	it('says not yet until enough good runs are recorded', () => {
		const state = classifyFactoryStep(draftStep(), [draftRun(sonnetHigh, 'passed')], [], rules);
		expect(state).toMatchObject({ status: 'not yet', reason: '1 of 3 good runs recorded' });
	});
	it('needs optimization after three good runs on the starting model', () => {
		const runs = [1, 2, 3].map(() => draftRun(sonnetHigh, 'passed'));
		const state = classifyFactoryStep(draftStep(), runs, [], rules);
		expect(state).toMatchObject({ status: 'needs optimization', next: sonnetMedium });
	});
	it('needs optimization when the step is failing', () => {
		const runs = [draftRun(sonnetHigh, 'passed'), draftRun(sonnetHigh, 'failed')];
		expect(classifyFactoryStep(draftStep(), runs, [], rules).reason).toBe(
			'failing: 1 of 2 runs failed'
		);
	});
	it('is optimized once the ladder is done, naming the kept setting', () => {
		const runs = [1, 2, 3].map(() => draftRun(haikuMax, 'passed'));
		const ledger = [
			tried(sonnetMedium, 'reverted'),
			tried(haikuMax, 'kept'),
			tried(haikuMedium, 'reverted', haikuMax)
		];
		const state = classifyFactoryStep(draftStep(haikuMax), runs, ledger, rules);
		expect(state).toMatchObject({
			status: 'optimized',
			reason: 'kept claude-haiku-5-5 max; ladder done'
		});
	});
	it('measures only runs with the current model setting', () => {
		const runs = [draftRun(sonnetHigh, 'failed'), draftRun(haikuMax, 'passed', 0.02)];
		expect(measureFactoryStep(runs, 'draft', haikuMax, 10)).toEqual(metrics(1, 0.02, 1000, 1));
	});
});
