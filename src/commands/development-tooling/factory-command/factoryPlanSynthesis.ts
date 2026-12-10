// @harness-uid u_kw7hf3onif
import type { FactorySpec, FactoryStep } from '../../../../packages/factory-runtime/src';
import type { FactoryJudgeRow, FactoryPlannedPart, FactoryUnitKind } from './factoryPlan.types';

function toPascal(id: string): string {
	return id
		.split(/[^A-Za-z0-9]+/)
		.filter(Boolean)
		.map((part) => part[0].toUpperCase() + part.slice(1))
		.join('');
}

function inferUnitKind(step: FactoryStep): FactoryUnitKind {
	if (step.kind === 'ai') return 'service';
	if ((step.outsideActions?.length ?? 0) > 0) return 'adapter';
	if (step.placement === 'client') return 'adapter';
	if (step.id.includes('store') || step.id.includes('persist')) return 'store';
	if (step.id.includes('job') || step.id.includes('schedule')) return 'job';
	return 'service';
}

function buildAiStepJudgeRows(step: Extract<FactoryStep, { kind: 'ai' }>): FactoryJudgeRow[] {
	return [
		{
			id: `${step.id}:ai-success`,
			lane: 'ai-replay',
			description: `Scripted fake model replays success for ${step.id}; verifies tools, inputs, and output shape.`,
			scenario: 'success',
			checkMode: 'tools-inputs-shape',
			expectedTools: [...step.ai.tools],
			expectedOutputFields: [...step.outputs],
			fixture: step.mock.fixture
		},
		{
			id: `${step.id}:ai-refused`,
			lane: 'ai-replay',
			description: `Scripted fake model replays refused action for ${step.id}; verifies guard refusal and output shape.`,
			scenario: 'refused-action',
			checkMode: 'tools-inputs-shape',
			expectedTools: [...step.ai.tools],
			expectedOutputFields: [...step.outputs],
			fixture: step.mock.fixture
		},
		{
			id: `${step.id}:ai-failure`,
			lane: 'ai-replay',
			description: `Scripted fake model replays model failure for ${step.id}; verifies failure policy handling.`,
			scenario: 'model-failure',
			checkMode: 'tools-inputs-shape',
			expectedTools: [],
			expectedOutputFields: [],
			fixture: step.mock.fixture
		}
	];
}

function buildStepJudgeRows(step: FactoryStep): FactoryJudgeRow[] {
	if (step.kind === 'ai') return buildAiStepJudgeRows(step);
	const targetDesc =
		step.kind === 'call-factory' ? ` (calls ${step.callFactory.factory})` : '';
	return [
		{
			id: `${step.id}:call`,
			lane: 'call',
			description: `Verify ${step.id}${targetDesc} returns declared outputs [${step.outputs.join(', ')}] for valid inputs.`,
			scenario: 'success',
			checkMode: 'contract',
			expectedOutputFields: [...step.outputs],
			fixture: step.mock.fixture
		},
		{
			id: `${step.id}:failure`,
			lane: 'failure',
			description: `Verify ${step.id}${targetDesc} honors failurePolicy (${step.failurePolicy ?? 'stop'}) on error.`,
			scenario: 'failure',
			checkMode: 'contract',
			fixture: step.mock.fixture
		}
	];
}

function collectCoveredRows(spec: FactorySpec, step: FactoryStep, index: number): string[] {
	const rows = [`step:${step.id}`];
	for (const action of step.outsideActions ?? []) {
		rows.push(`permission:${action}`, `failure:${action}`);
	}
	for (const flow of spec.flows) {
		if (flow.steps.includes(step.id)) rows.push(`flow:${flow.name}`);
	}
	if (index === spec.steps.length - 1) {
		for (const tr of spec.states.transitions) rows.push(`transition:${tr.from}->${tr.to}`);
		for (const failure of spec.failures) rows.push(`failure:${failure.action}`);
		for (const perm of spec.permissions) rows.push(`permission:${perm.action}`);
	}
	return [...new Set(rows)];
}

/** Synthesize default planned parts, contracts, and judge rows from a validated FactorySpec. */
export function synthesizeFactoryParts(spec: FactorySpec): FactoryPlannedPart[] {
	const slug = spec.name.toLowerCase();
	const parts: FactoryPlannedPart[] = [];
	for (let i = 0; i < spec.steps.length; i += 1) {
		const step = spec.steps[i];
		const unitKind = inferUnitKind(step);
		const judgeRows = buildStepJudgeRows(step);
		const dependsOn = [...new Set([...(step.after ?? []), ...(step.join ?? [])])];
		const lanes = [...new Set(judgeRows.map((row) => row.lane))];
		if (i === spec.steps.length - 1) {
			judgeRows.push(
				{
					id: `${step.id}:transition`,
					lane: 'transition',
					description: `Verify state machine transitions reach terminal states [${spec.states.terminal.join(', ')}].`,
					scenario: 'transition',
					checkMode: 'contract'
				},
				{
					id: `${step.id}:flow-replay`,
					lane: 'flow-replay',
					description: `Replay declared factory flows end-to-end against ${spec.name}.`,
					scenario: 'success',
					checkMode: 'contract'
				}
			);
			lanes.push('transition', 'flow-replay');
		}
		parts.push({
			name: toPascal(step.id),
			stepId: step.id,
			unitId: `${unitKind}.${slug}-${step.id}`,
			unitKind,
			reuseMark: 'factory-specific',
			contract: {
				responsibility: step.summary,
				inputs: [...step.inputs],
				outputs: [...step.outputs],
				errors: spec.interface.errors.map((err) => err.code)
			},
			dependsOn,
			designRowsCovered: collectCoveredRows(spec, step, i),
			judgeRows,
			proof: [...new Set(lanes)].join(', ')
		});
	}
	return parts;
}
