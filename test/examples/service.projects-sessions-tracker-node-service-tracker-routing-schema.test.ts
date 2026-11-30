import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { trackerRoutingSchema } from '../../src/services/projects-sessions/tracker-node-service/trackerRoutingSchema';
import { trackerTaskTypes } from '../../src/utils/agents-providers/trackerTaskType';

const unitId = 'service.projects-sessions-tracker-node-service-tracker-routing-schema';
const symbol = 'trackerRoutingSchema';

function succeeds(input: unknown): boolean {
	return trackerRoutingSchema.safeParse(input).success;
}

function record(state: string, cases: Array<{ name: string; input: unknown; output: boolean }>) {
	recordExampleCases(
		{ unitId, symbol, state, evidence: 'examples-cases', file: `${state}.json` },
		cases
	);
}

test('schema accepts an empty object and a complete override', () => {
	const full = {
		ladder: [
			{
				id: 'haiku',
				model: 'claude-haiku',
				effort: 'low',
				price: { input: 1, output: 2, cacheRead: 0, cacheWrite: 0 }
			},
			{ id: 'sol', model: 'm2', price: null }
		],
		learning: { minSamples: 5, upBelow: 0.5 },
		claudeOnlyUntil: '2026-11-27T10:39:00+00:00',
		modelStatusFile: '/home/box/coding/model-status.md',
		gemini: { enabled: true, model: 'g' }
	};
	expect(succeeds({})).toBe(true);
	expect(succeeds(full)).toBe(true);
	record('accepts-empty-and-full-routing-override', [
		{ name: 'empty object passes', input: {}, output: true },
		{ name: 'complete override passes', input: full, output: true }
	]);
});

test('schema rejects unknown keys, unknown rung ids and a fourth rung', () => {
	const cases = [
		{ name: 'unknown top-level key', input: { extra: 1 }, output: false },
		{ name: 'unknown ladder id', input: { ladder: [{ id: 'other', model: 'm' }] }, output: false },
		{
			name: 'fourth ladder rung',
			input: {
				ladder: [
					{ id: 'haiku', model: 'm' },
					{ id: 'terra', model: 'm' },
					{ id: 'sol', model: 'm' },
					{ id: 'sol', model: 'm' }
				]
			},
			output: false
		},
		{ name: 'empty model name', input: { ladder: [{ id: 'haiku', model: '' }] }, output: false }
	];
	for (const { input, output } of cases) expect(succeeds(input)).toBe(output);
	record('rejects-unknown-keys-and-bad-ladder-ids', cases);
});

test('schema rejects out-of-range learning, offset-less datetimes and relative status files', () => {
	const cases = [
		{ name: 'minSamples zero', input: { learning: { minSamples: 0 } }, output: false },
		{ name: 'minSamples above 1000', input: { learning: { minSamples: 1001 } }, output: false },
		{ name: 'minSamples fractional', input: { learning: { minSamples: 1.5 } }, output: false },
		{ name: 'upBelow above 1', input: { learning: { upBelow: 1.1 } }, output: false },
		{ name: 'upBelow negative', input: { learning: { upBelow: -0.1 } }, output: false },
		{
			name: 'claudeOnlyUntil without offset',
			input: { claudeOnlyUntil: '2026-11-27T10:39:00' },
			output: false
		},
		{
			name: 'relative modelStatusFile',
			input: { modelStatusFile: 'relative/path.md' },
			output: false
		},
		{
			name: 'negative rung price',
			input: {
				ladder: [
					{
						id: 'sol',
						model: 'm',
						price: { input: -1, output: 0, cacheRead: 0, cacheWrite: 0 }
					}
				]
			},
			output: false
		}
	];
	for (const { input, output } of cases) expect(succeeds(input)).toBe(output);
	record('rejects-out-of-range-learning-and-paths', cases);
});

test('taskRoutes accepts known task types with one to six routes only', () => {
	const type = trackerTaskTypes[0];
	const cases = [
		{ name: 'one route for a known type', input: { taskRoutes: { [type]: ['a'] } }, output: true },
		{ name: 'empty route list', input: { taskRoutes: { [type]: [] } }, output: false },
		{
			name: 'seven routes',
			input: { taskRoutes: { [type]: ['1', '2', '3', '4', '5', '6', '7'] } },
			output: false
		},
		{ name: 'empty route name', input: { taskRoutes: { [type]: [''] } }, output: false },
		{ name: 'unknown task type', input: { taskRoutes: { notATaskType: ['a'] } }, output: false }
	];
	for (const { input, output } of cases) expect(succeeds(input)).toBe(output);
	record('task-routes-need-one-to-six-model-names', cases);
});
