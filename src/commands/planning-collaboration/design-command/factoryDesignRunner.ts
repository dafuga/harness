// @harness-uid u_mivrfzcqpq
import { factoryAiModelConfig } from '../../../configs/agents-providers/factoryAiModelConfig';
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

import { resolve } from 'node:path';
import type { FactoryDesignOptions } from './factoryDesign.types';
import { runDesignViaFactory } from './factoryDesignViaFactory';

/** The programmatic entry has historically returned an absolute path for the local HTML sheet. */
export async function runFactoryDesign(name: string, options: FactoryDesignOptions = {}) {
	const receipt = await runDesignViaFactory(name, options);
	if (receipt.sheetHtmlPath)
		receipt.sheetHtmlPath = resolve(options.root ?? process.cwd(), receipt.sheetHtmlPath);
	return receipt;
}
