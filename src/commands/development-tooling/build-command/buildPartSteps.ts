// @harness-uid u_kw7hf3onif
import type { BuildLadderStep, StepSpec } from './buildPartLadder.types';
import type { BuildPart, TaskBuildStage } from './buildTask.types';
import { commandModel } from './commandModelRoute';

const haikuStep = (way: 'wire' | 'write', step: BuildLadderStep): StepSpec => ({
	way,
	step,
	model: commandModel,
	audit: way === 'wire',
	paid: true
});

/** Pure: the ladder of one part, rung by rung: script wire, Haiku wire x2, Haiku write x3. */
export function buildSteps(hasShortlist: boolean, canScriptWire: boolean): StepSpec[] {
	const steps: StepSpec[] = [];
	if (hasShortlist && canScriptWire)
		steps.push({
			way: 'script-wire',
			step: 'script-wire',
			model: 'script',
			audit: true,
			paid: false
		});
	if (hasShortlist)
		steps.push(haikuStep('wire', 'haiku-wire-1'), haikuStep('wire', 'haiku-wire-2'));
	steps.push(
		haikuStep('write', 'haiku-write-1'),
		haikuStep('write', 'haiku-write-2'),
		haikuStep('write', 'haiku-write-3')
	);
	return steps;
}

/** A paid code row from before turns were recorded counts as one; a lost network spends none. */
export const rowTurns = (row: Pick<TaskBuildStage, 'turns' | 'costUsd' | 'cause'>) =>
	row.turns ?? (row.costUsd > 0 && row.cause !== 'infra' ? 1 : 0);

const spentStep = (row: TaskBuildStage) =>
	row.stage === 'code' &&
	row.step !== undefined &&
	(rowTurns(row) > 0 || (row.step === 'script-wire' && row.cause !== 'infra'));

/** Pure: the ladder steps a part has spent across a build and every continue. */
export const stepsSpent = (part: Pick<BuildPart, 'stages'>) =>
	new Set(part.stages.filter(spentStep).map((row) => row.step));

/** Pure: the ladder steps a part may still take. `steps` is its ladder; the build's is write-only. */
export function stepsLeft(
	part: Pick<BuildPart, 'stages'>,
	steps: StepSpec[] = buildSteps(false, false)
) {
	const spent = stepsSpent(part);
	return steps.filter((spec) => !spent.has(spec.step)).length;
}
