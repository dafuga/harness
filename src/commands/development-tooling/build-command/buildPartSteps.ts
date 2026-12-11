// @harness-uid u_kw7hf3onif
import type { BuildLadderStep, StepSpec, StoredLadderStep } from './buildPartLadder.types';
import type { BuildPart, TaskBuildStage } from './buildTask.types';
import { commandModel } from './commandModelRoute';

/** A rung a coder runs: the build's by default, the fallback coder in its place when its turn comes. */
const coderStep = (way: 'wire' | 'write', step: BuildLadderStep): StepSpec => ({
	way,
	step,
	model: commandModel,
	audit: way === 'wire',
	paid: true
});

/**
 * Pure: the ladder of one part, rung by rung: script wire, wire x2, write x3. A rung is named for
 * the round it is, never for the model that writes it.
 */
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
	if (hasShortlist) steps.push(coderStep('wire', 'wire-1'), coderStep('wire', 'wire-2'));
	steps.push(
		coderStep('write', 'write-1'),
		coderStep('write', 'write-2'),
		coderStep('write', 'write-3')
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

/**
 * Pure: the rung a stored step names. A row kept before #1443 names it for Haiku (`haiku-write-2`):
 * it is the same rung, spent all the same.
 */
const ladderRung = (step?: StoredLadderStep) =>
	step?.replace(/^haiku-/, '') as BuildLadderStep | undefined;

/** Pure: the ladder steps a part has spent across a build and every continue, by their names now. */
export const stepsSpent = (part: Pick<BuildPart, 'stages'>) =>
	new Set(part.stages.filter(spentStep).map((row) => ladderRung(row.step)));

/** Pure: the ladder steps a part may still take. `steps` is its ladder; the build's is write-only. */
export function stepsLeft(
	part: Pick<BuildPart, 'stages'>,
	steps: StepSpec[] = buildSteps(false, false)
) {
	const spent = stepsSpent(part);
	return steps.filter((spec) => !spent.has(spec.step)).length;
}
