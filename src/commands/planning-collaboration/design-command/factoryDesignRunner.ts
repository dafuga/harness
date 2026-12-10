// @harness-uid u_mivrfzcqpq
import { resolve } from 'node:path';
import {
	DESIGN_STEP_MUSE_TEMPERATURE,
	MuseMetaAdapter,
	isMuseModel
} from '../../../../packages/factory-runtime/src';
import { structuredDesignCall } from '../../../adapters/agents-providers/module-task-runner-adapter/structuredDesignCall';
import { ExpectedCliError } from '../../../core/errors';
import { resolvePlanModelLadder } from '../../development-tooling/factory-command/factoryPlanContracts';
import type {
	FactoryDesignModelCaller,
	FactoryDesignOptions,
	FactoryDesignReceipt
} from './factoryDesign.types';
import {
	createFakeAskNotifier,
	createTrackerAskNotifier
} from '../../../services/planning-collaboration/factory-review-service/commitAndAsk';
import { factoryAiModelConfig } from '../../../configs/agents-providers/factoryAiModelConfig';
import { readFactoryBrief, validateFactoryName } from './factoryDesignBrief';
import { drawFactoryJson } from './factoryDesignDraw';
import { assertMockFactoryDesignSafe, createMockFactoryDesignCaller } from './factoryDesignMock';
import { emitAndAskFactoryDesign } from './factoryDesignReview';

export const FACTORY_DESIGN_MODEL = factoryAiModelConfig.model;
export const FACTORY_DESIGN_EFFORT = factoryAiModelConfig.effort;

export { FACTORY_DESIGN_MAX_FIX_ROUNDS } from './factoryDesignDraw';
export { checkFactoryDesign } from './factoryDesignCheck';
export { renderFactoryDesignDiagrams } from './factoryDesignDiagrams';
export { readFactoryBrief } from './factoryDesignBrief';
export {
	commitAndAsk,
	createFakeAskNotifier
} from '../../../services/planning-collaboration/factory-review-service/commitAndAsk';
export { approveFactoryDesign, checkFactoryDesignApproval } from './factoryDesignReview';

function liveCaller(cwd: string): FactoryDesignModelCaller {
	let cachedMuse: MuseMetaAdapter | undefined;
	return async (request) => {
		if (isMuseModel(request.model)) {
			cachedMuse ??= new MuseMetaAdapter();
			const res = await cachedMuse.callStructured({
				model: request.model,
				prompt: request.prompt,
				maxBudgetUsd: request.maxBudgetUsd,
				temperature: DESIGN_STEP_MUSE_TEMPERATURE,
				signal: AbortSignal.timeout(300_000)
			});
			return { model: res.model, costUsd: res.costUsd, data: res.data };
		}
		const res = await structuredDesignCall(cwd, {
			model: request.model,
			effort: request.effort,
			prompt: request.prompt,
			schema: request.schema,
			budget: request.maxBudgetUsd,
			signal: AbortSignal.timeout(300_000)
		});
		return { model: res.model, costUsd: res.costUsd, data: res.data };
	};
}

function resolveDesignModel(
	options: FactoryDesignOptions,
	env: Record<string, string | undefined>
) {
	if (!options.model && !options.maxModel && !env.HARNESS_FACTORY_MAX_MODEL) {
		return { model: factoryAiModelConfig.model, effort: factoryAiModelConfig.effort };
	}
	const [rung] = resolvePlanModelLadder({
		model: options.model,
		maxModel: options.maxModel,
		env
	});
	return { model: rung.model, effort: rung.effort };
}

function validateArgs(name: string, options: FactoryDesignOptions) {
	validateFactoryName(name);
	const budgetUsd = options.budgetUsd ?? 2;
	if (!Number.isFinite(budgetUsd) || budgetUsd <= 0) {
		throw new ExpectedCliError('Factory design budget must be positive.');
	}
	const env = options.env ?? process.env;
	const mock = options.mock === true || env.HARNESS_BUILD_MOCK === '1';
	if (mock) assertMockFactoryDesignSafe(options);
	if (!options.item?.trim()) {
		throw new ExpectedCliError('no item: pass --item <tracker id> for the review question.');
	}
	const { model, effort } = resolveDesignModel(options, env);
	return { root: resolve(options.root ?? process.cwd()), mock, budgetUsd, model, effort };
}

/** Run `harness design factory <Name>`: brief, draw, self-check, fix, sheet, commit and ask. */
export async function runFactoryDesign(
	name: string,
	options: FactoryDesignOptions = {}
): Promise<FactoryDesignReceipt> {
	const { root, mock, budgetUsd, model, effort } = validateArgs(name, options);
	const brief = readFactoryBrief(root, options);
	const drawn = await drawFactoryJson({
		name,
		brief,
		budgetUsd,
		model,
		effort,
		examples: options.examples,
		paid: !mock && !options.modelCaller,
		caller: mock
			? createMockFactoryDesignCaller(root, name, brief)
			: (options.modelCaller ?? liveCaller(root))
	});
	const notifier =
		options.notifier ?? (mock ? createFakeAskNotifier() : createTrackerAskNotifier());
	const out = await emitAndAskFactoryDesign(name, root, drawn.spec, {
		outDir: options.outDir,
		skipPngRender: options.skipPngRender,
		item: options.item,
		notifier
	});
	return {
		mode: mock ? 'MOCK' : 'LIVE',
		name,
		model,
		effort,
		factoryPath: out.factoryPath,
		blob: out.blob,
		costUsd: drawn.costUsd,
		paidCalls: drawn.modelCalls.filter((call) => call.paid).length,
		modelCalls: drawn.modelCalls,
		selfFixRounds: drawn.selfFixRounds,
		selfCheck: { valid: true, issues: [], spec: drawn.spec },
		diagramPaths: out.rendered.diagramPaths,
		sheetHtmlPath: out.rendered.sheetHtmlPath,
		sheetPngPaths: out.rendered.sheetPngPaths,
		sheet: out.rendered.sheet,
		ask: out.ask
	};
}
