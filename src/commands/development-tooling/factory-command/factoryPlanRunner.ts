// @harness-uid u_kw7hf3onif
import { runCommandLine } from './commandFactoryLine';
import { factoryPlanDir } from './factoryPlanApproval';
import { join, resolve } from 'node:path';
import type {
	FactoryStepImplementation,
	MuseMetaAdapter
} from '../../../../packages/factory-runtime/src';
import { factoryAiModelLadder } from '../../../configs/agents-providers/factoryAiModelConfig';
import { ExpectedCliError } from '../../../core/errors';
import {
	createFakeAskNotifier,
	createTrackerAskNotifier,
	createTrackerNoteNotifier
} from '../../../services/planning-collaboration/factory-review-service/commitAndAsk';
import { assertOfflineEnvironment } from '../build-command/buildStages';
import type {
	Design,
	Written,
	FactoryPlanModelCaller,
	FactoryPlanOptions,
	FactoryPlanRunResult
} from './factoryPlan.types';
import { commitAndAskFactoryPlan, readApprovedFactoryDesign } from './factoryPlanApproval';
import {
	createMockPlanCaller,
	resolvePlanModelLadder,
	writePartContracts
} from './factoryPlanContracts';
import { checkPlanCoverage } from './factoryPlanCoverage';
import { registerFactoryPartsInRegistry } from './factoryPlanRegistry';
import { planSharedModules } from './factoryPlanShared';
import { synthesizeFactoryParts } from './factoryPlanSynthesis';
import { emitFactoryPlan, sortPartsForReview } from './factoryPlanTable';
import { liveModelCaller } from './factoryRunModel';
import { runFactoryReferenceCheck } from './factoryReferenceCli';

export const FACTORY_PLAN_MODEL_LADDER = factoryAiModelLadder;
export const FACTORY_PLAN_MODEL = factoryAiModelLadder[0].model;
export const FACTORY_PLAN_EFFORT = factoryAiModelLadder[0].effort;

export { checkPlanCoverage, compareFactoryPlanApproval } from './factoryPlanCoverage';
export { registerFactoryPartsInRegistry } from './factoryPlanRegistry';
export { partContractReply } from './factoryPlanContracts';
export {
	approveFactoryPlan,
	readApprovedFactoryDesign,
	readApprovedFactoryPlan
} from './factoryPlanApproval';

/** Live caller for plan-factory AI calls: use the shared factory model transport. */
export function createPlanLiveCaller(
	cwd: string,
	museAdapter?: MuseMetaAdapter
): FactoryPlanModelCaller {
	const callLive = liveModelCaller(cwd, museAdapter);
	return (request) => callLive({ ...request, stepId: request.unitId });
}

function parsePlanConfig(options: FactoryPlanOptions) {
	const root = resolve(options.root ?? process.cwd());
	const env = options.env ?? process.env;
	const mock = options.mock === true || env.HARNESS_BUILD_MOCK === '1';
	const budgetUsd = options.budgetUsd ?? 2;
	if (!Number.isFinite(budgetUsd) || budgetUsd <= 0) {
		throw new ExpectedCliError('Factory plan budget must be positive.');
	}
	const modelLadder = resolvePlanModelLadder({
		modelLadder: options.modelLadder,
		model: options.model,
		maxModel: options.maxModel,
		env
	});
	if (mock) assertOfflineEnvironment(env);
	return { root, mock, budgetUsd, modelLadder };
}

export async function runFactoryPlan(
	name: string,
	options: FactoryPlanOptions = {}
): Promise<FactoryPlanRunResult> {
	const { root, mock, budgetUsd, modelLadder } = parsePlanConfig(options);
	const outDir = resolve(root, options.outDir ?? factoryPlanDir(name));
	const approvedDesign = 'designs/factories/' + name + '/factory.json';
	const approvalHashes = 'designs/factories/' + name + '/approved.json';
	const factory = 'FactoryPlanFactory';
	const state = await runCommandLine(
		{ name: factory, budgetUsd, onReceipt: options.onReceipt },
		{ approvedDesign, approvalHashes, root, outDir, trackerItem: options.item ?? '' },
		{
			'check-factory-references': async () => {
				const result = await runFactoryReferenceCheck({ root, phase: 'plan' });
				if (!result.valid) throw new ExpectedCliError(result.summary);
				return { output: { factoryCheckResult: result } };
			},
			'read-approved-design': () => ({
				output: { checkedDesign: readApprovedFactoryDesign(root, name).spec }
			}),
			'synthesize-parts': ({ inputs }) => ({
				output: { parts: synthesizeFactoryParts(inputs.checkedDesign as Design) }
			}),
			'write-contracts-judge-rows': async ({ inputs }) => {
				const parts = inputs.parts as ReturnType<typeof synthesizeFactoryParts>;
				const contracts = await writePartContracts(inputs.checkedDesign as Design, parts, {
					budgetUsd,
					paid: !mock && !modelLadder[0].model.startsWith('gpt-6'),
					ladder: modelLadder,
					caller: mock
						? createMockPlanCaller(parts)
						: (options.modelCaller ?? createPlanLiveCaller(root))
				});
				return {
					costUsd: contracts.costUsd,
					output: { contracts, judgeRows: contracts.parts.flatMap((part) => part.judgeRows) }
				};
			},
			...reviewSteps(name, options, { root, mock, modelLadder, budgetUsd })
		},
		{
			'check-factory-references': ['factory-reference-check:invoke'],
			'write-contracts-judge-rows': ['model-call:planner'],
			'commit-request-approval': ['git:commit', 'tracker:request-approval']
		}
	);
	return {
		...(state.planJson as FactoryPlanRunResult),
		factory,
		ask: state.approvalRequest as FactoryPlanRunResult['ask']
	};
}

/** Chief of Staff gets the review question unless a coordinator approves; mock runs record only. */
function planNotifier(options: FactoryPlanOptions, mock: boolean) {
	if (options.notifier) return options.notifier;
	if (mock) return createFakeAskNotifier();
	return options.approver === 'coordinator'
		? createTrackerNoteNotifier()
		: createTrackerAskNotifier();
}

function reviewSteps(
	name: string,
	options: FactoryPlanOptions,
	config: ReturnType<typeof parsePlanConfig>
): Record<string, FactoryStepImplementation> {
	const { root, mock, modelLadder } = config;
	return {
		'reconcile-registry-check-coverage': ({ inputs }) => {
			const { parts } = inputs.contracts as Written;
			const reconciledRegistry = sortPartsForReview(
				registerFactoryPartsInRegistry(join(root, 'harness.build.registry.json'), name, parts)
			);
			const coverage = checkPlanCoverage(inputs.checkedDesign as Design, reconciledRegistry);
			if (!coverage.complete)
				throw new ExpectedCliError(
					'Factory plan refused: uncovered design rows: ' + coverage.uncoveredRows.join(', ')
				);
			return { output: { reconciledRegistry, coverage } };
		},
		'emit-plan-review-sheets': async ({ inputs }) => {
			const { costUsd, modelCalls } = inputs.contracts as Written;
			const planJson = await emitFactoryPlan(
				{
					name,
					root,
					mock,
					designPath: 'designs/factories/' + name + '/factory.json',
					modelLadder,
					costUsd,
					modelCalls,
					sharedModules: planSharedModules(inputs.checkedDesign as Design)
				},
				inputs.reconciledRegistry as Written['parts'],
				inputs.coverage as ReturnType<typeof checkPlanCoverage>,
				options
			);
			return {
				output: { planJson, reviewSheets: [planJson.tablePngPath, planJson.phonePngPath] }
			};
		},
		'commit-request-approval': async ({ inputs }) => {
			const current = readApprovedFactoryDesign(root, name);
			if (JSON.stringify(current.spec) !== JSON.stringify(inputs.checkedDesign))
				throw new ExpectedCliError('Design changed during planning');
			const notifier = planNotifier(options, mock);
			const approvalRequest = await commitAndAskFactoryPlan(
				inputs.planJson as FactoryPlanRunResult,
				{ root, outDir: options.outDir, item: options.item, notifier, approver: options.approver }
			);
			return { output: { approvalRequest } };
		}
	};
}
