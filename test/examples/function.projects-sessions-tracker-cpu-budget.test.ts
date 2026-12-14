/** These states call the unit helpers and record the settings and guidance they return. */
import { test } from 'vitest';
import { recordExampleCases } from '../support/recordExampleCases';
import { expect } from '../verificationExpect';
import {
	trackerBudgetNode,
	trackerCpuBudget,
	trackerCpuBudgetEnvironment,
	trackerCpuBudgetRule
} from '../../src/utils/projects-sessions/trackerCpuBudget';

const recorded = {
	unitId: 'function.projects-sessions-tracker-cpu-budget',
	symbol: 'trackerCpuBudget',
	evidence: 'examples-cases'
};

test('Budgets non-Harbor work on the second Mac', () => {
	const onSecondMac = trackerBudgetNode('harbor-mbp-2');
	const onOtherMac = trackerBudgetNode('other-mac');
	const budget = trackerCpuBudget('harbor-mbp-2', 'Harness');

	expect(onSecondMac).toBe(true);
	expect(onOtherMac).toBe(false);
	expect(budget).toBe(4);
	recordExampleCases(
		{
			...recorded,
			state: 'budgets-non-harbor-work-on-the-second-mac',
			file: 'budgets-non-harbor-work-on-the-second-mac.json'
		},
		[
			{ name: 'Recognizes the second Mac', input: { node: 'harbor-mbp-2' }, output: onSecondMac },
			{ name: 'Ignores another Mac', input: { node: 'other-mac' }, output: onOtherMac },
			{
				name: 'Budgets Harness work',
				input: { node: 'harbor-mbp-2', project: 'Harness' },
				output: budget
			}
		]
	);
});

test('Exempts the Harbor project and other machines', () => {
	const harborProject = trackerCpuBudget('harbor-mbp-2', '  HARBOR  ');
	const otherMachine = trackerCpuBudget('other-mac', 'Harness');

	expect(harborProject).toBeUndefined();
	expect(otherMachine).toBeUndefined();
	recordExampleCases(
		{
			...recorded,
			state: 'exempts-the-harbor-project-and-other-machines',
			file: 'exempts-the-harbor-project-and-other-machines.json'
		},
		[
			{
				name: 'Exempts Harbor project',
				input: { node: 'harbor-mbp-2', project: '  HARBOR  ' },
				output: harborProject
			},
			{
				name: 'Exempts another machine',
				input: { node: 'other-mac', project: 'Harness' },
				output: otherMachine
			}
		]
	);
});

test('Sets consistent worker limits and command guidance', () => {
	const environment = trackerCpuBudgetEnvironment(3);
	const rule = trackerCpuBudgetRule(3);

	expect(environment).toEqual([
		'TRACKER_CPU_BUDGET=3',
		'CMAKE_BUILD_PARALLEL_LEVEL=3',
		'CARGO_BUILD_JOBS=3',
		'OMP_NUM_THREADS=3',
		'RAYON_NUM_THREADS=3',
		'GOMAXPROCS=3',
		'MAKEFLAGS=-j3'
	]);
	expect(rule).toContain('--maxWorkers=3');
	expect(rule).toContain('--workers=3');
	expect(rule).toContain('-j3');
	expect(rule).toContain('one test suite at a time');
	expect(rule).toContain('no parallel browser runs');
	recordExampleCases(
		{
			...recorded,
			state: 'sets-consistent-worker-limits-and-command-guidance',
			file: 'sets-consistent-worker-limits-and-command-guidance.json'
		},
		[
			{
				name: 'Sets environment limits and worker guidance',
				input: { cores: 3 },
				output: { environment, rule }
			}
		]
	);
});
