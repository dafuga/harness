import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { fixedTaskRoute } from '../../src/utils/agents-providers/fixedTaskRoute';
import { ladderFrom } from '../../src/utils/agents-providers/parseTrackerModelSpec';

const ladder = ladderFrom();
const meta = (state: string) => ({
	unitId: 'function.agents-providers-pick-tracker-model',
	symbol: 'fixedTaskRoute',
	state,
	evidence: 'examples-cases',
	file: `${state}.json`
});

test('Routes coordinator work to Opus high', () => {
	const item = { title: 'Coordinate' };
	const output = fixedTaskRoute(item, ladder, 'coordinator');
	expect(output).toEqual({
		steps: [
			{
				id: 'opus',
				cli: 'claude',
				model: 'claude-opus-5-5',
				effort: 'high',
				price: { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 8 }
			}
		],
		why: 'coordinator: Opus high'
	});
	recordExampleCases(meta('routes-coordinator-work-to-opus-high'), [
		{
			name: 'coordinator item uses the built-in Opus route',
			input: { item, ladder, type: 'coordinator' },
			output
		}
	]);
});

test('Retries a deploy on Opus except for BuildFlexity', () => {
	const item = { title: 'Deploy hub' };
	const output = fixedTaskRoute(item, ladder, 'deploy');
	expect(output?.steps.map(({ model, effort }) => [model, effort])).toEqual([
		['claude-sonnet-5-5', 'high'],
		['claude-opus-5-5', 'high']
	]);
	expect(output?.why).toBe('deploy: Sonnet high');
	const buildflexity = { project: 'buildflexity' };
	const buildflexityOutput = fixedTaskRoute(buildflexity, ladder, 'deploy');
	expect(buildflexityOutput).toEqual({
		steps: [
			{
				id: 'opus',
				cli: 'claude',
				model: 'claude-opus-5-5',
				effort: 'high',
				price: { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 8 }
			}
		],
		why: 'deploy: Opus high'
	});
	recordExampleCases(meta('retries-a-deploy-on-opus-except-buildflexity'), [
		{
			name: 'ordinary deploy starts on Sonnet and retries on Opus',
			input: { item, ladder, type: 'deploy' },
			output
		},
		{
			name: 'BuildFlexity deploy stays on Opus',
			input: { item: buildflexity, ladder, type: 'deploy' },
			output: buildflexityOutput
		}
	]);
});

test('Uses the model-status table and the design default', () => {
	const table = { coordinator: 'sonnet:low' };
	const coordinator = fixedTaskRoute({}, ladder, 'coordinator', table);
	expect(coordinator?.why).toBe('coordinator: Sonnet low');
	const design = fixedTaskRoute({}, ladder, 'design');
	expect(design?.steps[0].model).toBe('claude-opus-5-5');
	expect(design?.steps[0].effort).toBe('high');
	expect(design?.why).toBe('design: Opus high');
	// Fable runs only when named on the item, even where model-status.md names it for design.
	expect(fixedTaskRoute({}, ladder, 'design', { design: 'fable:high' })?.why).toBe(
		'design: Opus high'
	);
	recordExampleCases(meta('uses-the-model-status-table-and-design-default'), [
		{
			name: 'coordinator route follows model-status table',
			input: { item: {}, ladder, type: 'coordinator', table },
			output: coordinator
		},
		{
			name: 'design route defaults to Opus high',
			input: { item: {}, ladder, type: 'design' },
			output: design
		}
	]);
});

test('Returns undefined for other task types', () => {
	const simple = fixedTaskRoute({ title: 'Fix typo' }, ladder, 'simple');
	const fallback = fixedTaskRoute({}, ladder, 'default');
	expect(simple).toBeUndefined();
	expect(fallback).toBeUndefined();
	recordExampleCases(meta('returns-undefined-for-other-task-types'), [
		{
			name: 'simple task has no fixed route',
			input: { item: { title: 'Fix typo' }, ladder, type: 'simple' },
			output: { isUndefined: simple === undefined }
		},
		{
			name: 'default task has no fixed route',
			input: { item: {}, ladder, type: 'default' },
			output: { isUndefined: fallback === undefined }
		}
	]);
});
