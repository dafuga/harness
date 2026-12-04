// @harness-uid u_kw7hf3onif
import { ExpectedCliError } from '../../../core/errors';
import { generateDesignPlan } from './generateDesignPlan';
import { formatDesignOnlyPlan } from './designOnlyPlan';
import { approvedBuildDesign } from './approvedBuildDesign';
import { approvedDrawnDesign } from './drawnDesignApproval';
import { hasPageDesign, readPageDesign, savePageDesign } from './pageDesignManifest';
import type { BuildKind, BuildOptions } from './buildStages.types';

export async function planTarget(kind: BuildKind, name: string, options: BuildOptions) {
	if (options.mock || process.env.HARNESS_BUILD_MOCK === '1')
		throw new ExpectedCliError('Design planning needs a live model. Mock mode made no model call.');
	if ([options.goal, options.from, options.designTier, options.video].some(Boolean))
		throw new ExpectedCliError('Planning accepts only the target name as input.');
	const budget = Number(options.budgetUsd ?? 5);
	if (!Number.isFinite(budget) || budget <= 0)
		throw new ExpectedCliError('Plan budget must be positive.');
	const detailed = [options.verbose, options.json].some(Boolean);
	const plan = await generateDesignPlan(name, process.cwd(), { budget, kind, verbose: detailed });
	return detailed ? plan : formatDesignOnlyPlan(plan);
}
async function reviewedDesign(kind: BuildKind, name: string, options: BuildOptions) {
	const root = process.cwd(),
		approved = await approvedBuildDesign(kind, name, root);
	if (approved) return savePageDesign(root, name, approved.design, kind);
	const saved = await hasPageDesign(root, name, kind);
	const drawn = await approvedDrawnDesign(root, name, options, saved);
	if (drawn) return savePageDesign(root, name, drawn, kind);
	try {
		const { tree, ...saved } = await readPageDesign(root, name, kind);
		if (tree.revision !== saved.revision)
			throw new ExpectedCliError('Approved design revision changed.');
		return saved;
	} catch (e) {
		if (e instanceof ExpectedCliError && e.message.includes('ENOENT')) return undefined;
		throw e;
	}
}
export async function designTarget(kind: BuildKind, name: string, options: BuildOptions) {
	const design = await reviewedDesign(kind, name, options);
	if (!design) return undefined;
	if (options.json || options.verbose)
		return { mode: 'design', status: 'approved', generation: 'skipped', costUsd: 0, ...design };
	return [
		name + ' — approved design',
		'Artboard | Picture',
		'--- | ---',
		...design.artboards.map((a) => a.name + ' | ' + a.path),
		'Saved manifest ' + design.manifest
	].join('\n');
}
