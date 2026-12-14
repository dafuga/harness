// @harness-uid u_kw7hf3onif
import type { FactoryRunOptions } from './factoryRun.types';
import type { FactoryLoadedStep } from './factoryRunLoad.types';
import type { FactoryRunConfig, FactoryRunContext } from './factoryRunRunner.types';
import { wireDesignStep } from './uiDesignRun';
import { hydrateManifestObject, wrapManifestDeps } from './uiWiringManifest';
import { buildStep } from './uiWiringRunBuild';
import { inferStep, saveWiringPlan } from './uiWiringRunPlan';
import { publishWiringArtifacts } from './uiWiringSheet';

export { isDraftPlan } from './uiWiringRunPlan';
export { buildInstructions } from './uiWiringRunPrompts';

export function wireStep(cfg: FactoryRunConfig, ctx: FactoryRunContext, options: FactoryRunOptions, step: string) {
	return (loaded: FactoryLoadedStep) => {
		const { fn } = loaded;
		const root = options.uiProjectRoot ?? cfg.root;
		const operation = cfg.spec.name + '/' + step;
		if (operation === 'UIPlanFactory/load-and-capture') {
			loaded.fn = (input, deps) =>
				fn(
					{ ...input, ...(input.manifest ? { manifest: hydrateManifestObject(root, input.manifest) } : {}) },
					wrapManifestDeps(root, deps)
				);
		}
		if (operation === 'UIPlanFactory/infer-data') loaded.fn = inferStep(root, cfg, fn);
		if (operation === 'UIPlanFactory/save-plan') {
			loaded.fn = async (input, deps) => {
				const { plan, result } = await saveWiringPlan({ root, cfg, run: ctx, model: options.model }, fn, input, deps);
				await publishWiringArtifacts(cfg, ctx, plan);
				return result;
			};
		}
		if (
			operation === 'UIBuildFactory/code-part' &&
			(!cfg.mock || ctx.bag.wiringPath || ctx.bag.planCommit || (ctx.bag._coordinatorFindings && ctx.bag.approvedPlan))
		) {
			loaded.fn = buildStep(root, cfg, ctx, fn);
		}
		wireDesignStep(cfg, ctx, options, step)(loaded);
		return loaded;
	};
}
