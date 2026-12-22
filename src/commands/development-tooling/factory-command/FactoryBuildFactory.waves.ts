import { planWaves } from '@dafuga01/factory-runtime/modules/planWaves';
import { runWaves } from '@dafuga01/factory-runtime/modules/runWaves';
import { ExpectedCliError } from '../../../core/errors';
import type { FactoryStepBuildOutcome, FactoryWaveBase } from './factoryBuild.types';
import { buildSingleStep } from './factoryBuildStep';
import { keptSteps, saveProgress } from './FactoryBuildFactory.kept';
import type { FactoryPlannedPart } from './factoryPlan.types';

const order = planWaves({ maxItems: 100, outside: 'done' });
const atOnce = 12;
const line = runWaves({ atOnce, onFailure: 'finish-wave', waitForSlotsMs: 0 });

/** Steps in waves: each after what it needs. Steps that need each other are refused. */
export function planStepWaves(parts: readonly FactoryPlannedPart[]): FactoryPlannedPart[][] {
	const byId = new Map(parts.map((part) => [part.stepId, part]));
	const plan = order(parts.map(({ stepId, dependsOn }) => ({ id: stepId, dependsOn })));
	if (!plan.ok)
		throw new ExpectedCliError(`steps-not-ordered: ${plan.reason} ${plan.ids.join(', ')}`);
	return plan.waves.map((wave) => wave.map((id) => byId.get(id)!));
}

/** Build wave by wave; the wave with a twice-failed step is the last one. */
export async function buildStepWaves(
	waves: FactoryPlannedPart[][],
	base: FactoryWaveBase,
	outsideByStep: Map<string, string[] | undefined>
) {
	const parts = waves.flat();
	const byId = new Map(parts.map((part) => [part.stepId, part]));
	const kept = new Set(base.resume ? (await keptSteps(base, parts)).keep : []);
	const waveOf = new Map(waves.flatMap((wave, w) => wave.map((part) => [part.stepId, w])));
	const built = new Map<string, FactoryStepBuildOutcome>();
	const thrown: unknown[] = [];
	const run = async (id: string, upstream: Readonly<Record<string, unknown>>) => {
		const outcome = await buildSingleStep({
			...base,
			resume: kept.has(id),
			part: byId.get(id)!,
			wave: waveOf.get(id)!,
			upstreamOutputs: Object.assign({}, ...Object.values(upstream)),
			outsideActions: outsideByStep.get(id)
		});
		built.set(id, outcome);
		return { status: outcome.step.status, output: outcome.sampleOutputs };
	};
	const { stoppedBy, results } = await line({
		waves: waves.map((wave) => wave.map((part) => part.stepId)),
		slots: () => atOnce,
		run: (id, { upstream }) =>
			run(id, upstream).catch((error: unknown) => {
				thrown.push(error);
				throw error;
			}),
		save: ({ id, status }) => saveProgress(base.outDir, byId.get(id)!, status)
	});
	// A model or money error is not a failed step: it ends the build under its own name.
	if (thrown.length) throw thrown[0];
	if (stoppedBy === 'save-failed')
		throw new ExpectedCliError(results.find((r) => r.reason?.startsWith('Not saved'))!.reason);
	const outcomes = parts.flatMap((part) => built.get(part.stepId) ?? []);
	return {
		steps: outcomes.map((outcome) => outcome.step),
		modelCalls: outcomes.flatMap((outcome) => outcome.modelCalls)
	};
}
