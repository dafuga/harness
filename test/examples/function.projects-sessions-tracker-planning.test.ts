import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	encodeTrackerArtifact,
	trackerPlanning,
	trackerPlanningStage
} from '../../src/utils/projects-sessions/trackerPlanning';

test('Projects stage documents and promotions', () => {
	const input = {
		planning_artifact_idea: JSON.stringify({ summary: 'Plan summary' }),
		planning_promotion_detail: JSON.stringify({ by: 'daniel', at: '2026-11-29T10:00:00Z' })
	};
	const output = trackerPlanning(input);
	expect(output).toEqual({
		artifacts: { idea: { summary: 'Plan summary' } },
		promotions: [{ stage: 'detail', by: 'daniel', at: '2026-11-29T10:00:00Z' }]
	});
	recordExampleCases(
		{
			unitId: 'function.projects-sessions-tracker-planning',
			symbol: 'trackerPlanning',
			state: 'projects-stage-documents-and-promotions',
			evidence: 'examples-cases',
			file: 'projects-stage-documents-and-promotions.json'
		},
		[{ name: 'projects valid stage records', input, output }]
	);
});

test('Drops unreadable or invalid stage fields', () => {
	const input = {
		planning_artifact_detail: '{not json',
		planning_artifact_design: JSON.stringify({ summary: 'x', extra: 1 }),
		planning_artifact_build: '{}',
		planning_promotion_build: JSON.stringify({ by: 'daniel', at: 'yesterday' })
	};
	const output = trackerPlanning(input);
	const emptyOutput = trackerPlanning({});
	expect(output).toEqual({ artifacts: {}, promotions: [] });
	expect(emptyOutput).toEqual({ artifacts: {}, promotions: [] });
	recordExampleCases(
		{
			unitId: 'function.projects-sessions-tracker-planning',
			symbol: 'trackerPlanning',
			state: 'drops-unreadable-or-invalid-stage-fields',
			evidence: 'examples-cases',
			file: 'drops-unreadable-or-invalid-stage-fields.json'
		},
		[
			{ name: 'drops invalid records', input, output },
			{ name: 'projects absent fields', input: {}, output: emptyOutput }
		]
	);
});

test('Stage follows the latest promotion', () => {
	const inputs = [
		{},
		{ planning_promotion_detail: 'x' },
		{ planning_promotion_detail: 'x', planning_promotion_build: 'y' }
	];
	const outputs = inputs.map(trackerPlanningStage);
	expect(outputs).toEqual(['idea', 'detail', 'build']);
	recordExampleCases(
		{
			unitId: 'function.projects-sessions-tracker-planning',
			symbol: 'trackerPlanningStage',
			state: 'stage-follows-the-latest-promotion',
			evidence: 'examples-cases',
			file: 'stage-follows-the-latest-promotion.json'
		},
		inputs.map((input, index) => ({
			name: `projects ${outputs[index]} stage`,
			input,
			output: outputs[index]
		}))
	);
});

test('Encode rejects an empty artifact', () => {
	const nullOutput = encodeTrackerArtifact(null);
	const validOutput = encodeTrackerArtifact({ summary: 'Hi' });
	let error: { message: string; status: number } | undefined;
	try {
		encodeTrackerArtifact({});
	} catch (caught) {
		if (caught instanceof Error && 'status' in caught && typeof caught.status === 'number') {
			error = { message: caught.message, status: caught.status };
		}
	}
	expect(nullOutput).toBeNull();
	expect(validOutput).toBe('{"summary":"Hi"}');
	expect(error).toEqual({ message: 'invalid planning artifact', status: 400 });
	recordExampleCases(
		{
			unitId: 'function.projects-sessions-tracker-planning',
			symbol: 'encodeTrackerArtifact',
			state: 'encode-rejects-an-empty-artifact',
			evidence: 'examples-cases',
			file: 'encode-rejects-an-empty-artifact.json'
		},
		[
			{ name: 'clears the artifact', input: null, output: nullOutput },
			{ name: 'encodes a summary', input: { summary: 'Hi' }, output: validOutput },
			{ name: 'rejects an empty artifact', input: {}, output: error }
		]
	);
});
