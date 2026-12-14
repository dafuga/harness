import { z } from 'zod';
import type { FactoryRunStepReceipt } from './factoryRun.types';
import { verifyJudgeVisionProof } from './factoryRunUiJudgeImages';
import type { JudgeImageProof } from './factoryRunUiJudgeImages.types';
import type {
	PostTestFactoryStateJudgeResult,
	StateJudgeBatch,
	StateJudgeModelCaller
} from './factoryRunUiStateJudge.types';
import {
	classifyDuplicateAlias,
	detectMissingStateSignalPlanFault,
	isHostOwnedCloseOrExpectedReturn,
	type PlanStateWithReach
} from './factoryRunUiStateJudgeClassify';
import {
	buildStateJudgeBatchPrompt,
	extractPriorEyeReviewCoverage,
	planStateJudgeBatches,
	stateKey
} from './factoryRunUiStateJudgePlan';
import type { ComponentSlotMap } from './uiWiringSlotMap';

const stateJudgeResponseSchema = z.object({
	eyeReviewPassed: z.boolean(),
	reviewedStates: z.array(z.string().min(1)).default([]),
	visibleDetails: z.array(z.string().min(1)).default([]),
	visualFailures: z
		.array(
			z.object({
				part: z.string().min(1),
				state: z.string().min(1),
				viewport: z.string().min(1),
				selector: z.string().min(1),
				kind: z.enum(['missing', 'wrong', 'layout', 'text']),
				detail: z.string().min(1)
			})
		)
		.default([])
});

type PlanLike = {
	uiWiring?: {
		slotMaps?: ComponentSlotMap[];
		states?: PlanStateWithReach[];
	};
};

function formatFailure(f: z.infer<typeof stateJudgeResponseSchema>['visualFailures'][number]): string {
	return `[${f.part}, state="${f.state}", viewport=${f.viewport}] ${f.selector} (${f.kind}): ${f.detail}`;
}

function checkBatchCoverage(batch: StateJudgeBatch, reported: readonly string[]): string[] {
	const set = new Set(reported.map((s) => s.trim().toLowerCase()));
	const missing: string[] = [];
	for (const ref of batch.states) {
		const exact = ref.state.toLowerCase();
		const qualified = `${ref.part}:${ref.state}`.toLowerCase();
		if (!set.has(exact) && !set.has(qualified)) missing.push(`${ref.part}:${ref.state}`);
	}
	return missing;
}

/**
 * Review all non-previously-reviewed captured states from run-test-factory sequentially
 * (at most 4 states per model call, sha256-deduplicated). Fails closed on any missing
 * state coverage, missing vision proof, or visual failure.
 */
export async function runPostTestFactoryStateJudge(opts: {
	outDir: string;
	indexPath?: string;
	approvedPlan?: PlanLike;
	priorReceipts?: readonly FactoryRunStepReceipt[];
	callModel: StateJudgeModelCaller;
	modelName?: string;
	maxBudgetUsd?: number;
}): Promise<PostTestFactoryStateJudgeResult> {
	const { alreadyReviewed, priorShas } = extractPriorEyeReviewCoverage(opts.priorReceipts ?? []);
	const { allCapturedStates, batches } = planStateJudgeBatches({
		outDir: opts.outDir,
		indexPath: opts.indexPath,
		alreadyReviewed,
		priorShas
	});

	const proofs: JudgeImageProof[] = [];
	const reviewedKeys = new Set<string>(alreadyReviewed);
	const reviewedStates: string[] = [];
	const failures: string[] = [];
	const planWarnings: string[] = [];
	let totalCostUsd = 0;
	const planStates = opts.approvedPlan?.uiWiring?.states;

	for (const batch of batches) {
		const nonBlockingStates = new Set<string>();
		for (const ref of batch.states) {
			const entry = planStates?.find((s) => s.name === ref.state);
			if (isHostOwnedCloseOrExpectedReturn(entry)) nonBlockingStates.add(ref.state.toLowerCase());
			const planFault = detectMissingStateSignalPlanFault(entry);
			if (planFault) {
				nonBlockingStates.add(ref.state.toLowerCase());
				planWarnings.push(
					`Plan fault (non-blocking): ${ref.part} state="${ref.state}" cannot be distinguished by the builder (${planFault}); complete the plan fixtureProps/props.`
				);
			}
		}
		const prompt = buildStateJudgeBatchPrompt({
			batch,
			states: planStates,
			slotMaps: opts.approvedPlan?.uiWiring?.slotMaps
		});
		const callRes = await opts.callModel(
			{
				stepId: 'run-test-factory',
				model: opts.modelName ?? 'muse-ember-1.1',
				effort: 'medium',
				prompt,
				schema: stateJudgeResponseSchema,
				maxBudgetUsd: opts.maxBudgetUsd ?? 0.5,
				imagePaths: batch.images.map((img) => img.path)
			},
			batch
		);
		totalCostUsd += callRes.costUsd ?? 0;
		const parsed = stateJudgeResponseSchema.safeParse(callRes.data);
		if (!parsed.success) {
			failures.push(
				`Batch #${batch.batchIndex + 1} (${batch.states.map((s) => s.state).join(', ')}) returned invalid judge JSON; failing closed.`
			);
			continue;
		}
		const data = parsed.data;
		const missingStates = checkBatchCoverage(batch, data.reviewedStates);
		if (missingStates.length) {
			failures.push(
				`Judge did not review all states in batch #${batch.batchIndex + 1} (missing: ${missingStates.join(', ')}); failing closed.`
			);
		}
		let proof: JudgeImageProof;
		if (batch.images.length > 0) {
			proof = verifyJudgeVisionProof({
				model: callRes.model,
				images: batch.images,
				data,
				knownTexts: []
			});
		} else {
			if (!data.visibleDetails.length) {
				failures.push(
					`Batch #${batch.batchIndex + 1} (deduplicated aliases only) returned no visibleDetails; failing closed.`
				);
			}
			proof = {
				model: callRes.model,
				imageCount: 0,
				images: [],
				visibleDetails: data.visibleDetails
			};
		}
		proof.reviewedStates = batch.states.map((s) => `${s.part}:${s.state}`);
		if (callRes.fallbackReason) proof.fallbackReason = callRes.fallbackReason;
		proofs.push(proof);

		if (!missingStates.length) {
			for (const ref of batch.states) {
				reviewedKeys.add(stateKey(ref.part, ref.state));
				reviewedStates.push(`${ref.part}:${ref.state}`);
			}
		}
		const blockingFailures = data.visualFailures.filter((f) => {
			const lowerState = f.state.trim().toLowerCase();
			const matchedAlias = batch.duplicateAliases.find(
				(a) => a.state.toLowerCase() === lowerState && a.viewport.toLowerCase() === f.viewport.trim().toLowerCase()
			);
			if (matchedAlias && /pixel-identical|identical to|not differentiated/i.test(f.detail)) {
				const cls = classifyDuplicateAlias(matchedAlias, planStates);
				if (cls.kind === 'expected-same' || cls.kind === 'plan-fault') return false;
			}
			if (!nonBlockingStates.has(lowerState)) return true;
			const entry = planStates?.find((s) => s.name?.toLowerCase() === lowerState);
			// Host-owned close (a) or missing state-signal plan fault (b): do not block builder
			if (isHostOwnedCloseOrExpectedReturn(entry) || detectMissingStateSignalPlanFault(entry)) {
				return false;
			}
			return true;
		});
		for (const f of blockingFailures) failures.push(formatFailure(f));
		if (!data.eyeReviewPassed && !data.visualFailures.length) {
			failures.push(
				`Batch #${batch.batchIndex + 1} (${batch.states.map((s) => s.state).join(', ')}) returned eyeReviewPassed=false without visualFailures.`
			);
		}
	}

	const uncovered = allCapturedStates.filter((s) => !reviewedKeys.has(stateKey(s.part, s.state)));
	if (uncovered.length) {
		failures.push(
			`Unreviewed captured states remain (${uncovered.map((s) => `${s.part}:${s.state}`).join(', ')}); failing closed.`
		);
	}

	const passed = failures.length === 0;
	return {
		passed,
		proofs,
		reviewedStates,
		failures,
		planWarnings,
		totalCostUsd,
		...(passed ? {} : { error: `Eye review did not pass: ${failures.join(' / ')}` })
	};
}
