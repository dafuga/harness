// @harness-uid u_mivrfzcqpq
import { resolve } from 'node:path';
import type { MuseMetaAdapter } from '../../../../packages/factory-runtime/src';
import { factoryAiModelLadder } from '../../../configs/agents-providers/factoryAiModelConfig';
import { ExpectedCliError } from '../../../core/errors';
import {
	createFakeAskNotifier,
	createTrackerAskNotifier
} from '../../../services/planning-collaboration/factory-review-service/commitAndAsk';
import { liveModelCaller } from '../../development-tooling/factory-command/factoryRunModel';
import type {
	FactoryDesignModelCaller,
	FactoryDesignOptions,
	FactoryDesignReceipt
} from './factoryDesign.types';
import { readFactoryBrief, validateFactoryName } from './factoryDesignBrief';
import { drawFactoryJson, resolveDesignModelLadder } from './factoryDesignDraw';
import { assertMockFactoryDesignSafe, createMockFactoryDesignCaller } from './factoryDesignMock';
import { emitAndAskFactoryDesign } from './factoryDesignReview';

export const FACTORY_DESIGN_MODEL_LADDER = factoryAiModelLadder;
export const FACTORY_DESIGN_MODEL = factoryAiModelLadder[0].model;
export const FACTORY_DESIGN_EFFORT = factoryAiModelLadder[0].effort;

export { FACTORY_DESIGN_MAX_FIX_ROUNDS, resolveDesignModelLadder } from './factoryDesignDraw';
export { checkFactoryDesign } from './factoryDesignCheck';
export { renderFactoryDesignDiagrams } from './factoryDesignDiagrams';
export { readFactoryBrief } from './factoryDesignBrief';
export {
	commitAndAsk,
	createFakeAskNotifier
} from '../../../services/planning-collaboration/factory-review-service/commitAndAsk';
export { approveFactoryDesign, checkFactoryDesignApproval } from './factoryDesignReview';

/** Live caller for design-factory AI calls: routes `muse-*` to MuseMetaAdapter and `claude-*` to structuredDesignCall. */
export function createDesignLiveCaller(
	cwd: string,
	museAdapter?: MuseMetaAdapter
): FactoryDesignModelCaller {
	const callLive = liveModelCaller(cwd, museAdapter);
	return (request) =>
		callLive({
			stepId: `design-${request.role}`,
			model: request.model,
			effort: request.effort,
			prompt: request.prompt,
			schema: request.schema,
			maxBudgetUsd: request.maxBudgetUsd
		});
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
	const modelLadder = resolveDesignModelLadder({
		modelLadder: options.modelLadder,
		model: options.model,
		maxModel: options.maxModel,
		env
	});
	return { root: resolve(options.root ?? process.cwd()), mock, budgetUsd, modelLadder };
}

/** Run `harness design factory <Name>`: brief, draw along ladder, self-check, fix, sheet, commit and ask. */
export async function runFactoryDesign(
	name: string,
	options: FactoryDesignOptions = {}
): Promise<FactoryDesignReceipt> {
	const { root, mock, budgetUsd, modelLadder } = validateArgs(name, options);
	const brief = readFactoryBrief(root, options);
	const drawn = await drawFactoryJson({
		name,
		brief,
		budgetUsd,
		ladder: modelLadder,
		examples: options.examples,
		paid: !mock && !options.modelCaller,
		caller: mock
			? createMockFactoryDesignCaller(root, name, brief)
			: (options.modelCaller ?? createDesignLiveCaller(root, options.museAdapter))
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
		model: drawn.model,
		effort: drawn.effort,
		modelLadder,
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
