// @harness-uid u_kw7hf3onif
import type { Design } from './generateDesignPlan.types';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { tmpdir } from 'node:os';
import type { Page } from '@playwright/test';
import {
	inspectPlanBoard,
	planWorkflow,
	publishRun,
	saveRenderedArtboard
} from './designPlanArtboard';
import { runDesignStages } from './designPlanStages';
import type { BuildKind } from './buildStages.types';
import { checkDesignPlan } from './checkDesignPlan';
import { planSizePictures } from './designSizePictures';
import type { SizedReview } from './designSizePictures.types';
import { formatDesignOnlyPlan } from './designOnlyPlan';
import { newPlanRun } from './planReplay';
import type { ProposalInput } from './designPlanProposal.types';
import { reviewPlanParts } from './splitPlanParts';
import { readPageDesign } from './pageDesignManifest';
import { planChange } from './planChange';
import { checkChangePlan } from './checkChangePlan';
import type { ChangePlan } from './planChange.types';
import { readAppSettings } from './buildAppSettings';
import { capture } from './designPlanCapture';
import { preparePageLayouts } from './layoutCrops';
import { formatLayouts } from './layoutCatalog';
import { settlePlannedModules } from './moduleCatalog';
import { runPartsSheetReview } from './partsSheetReview';
import { discoverOtherPlans } from './plannedPlanCatalog';
import { applyPlannedSharedMatches } from './plannedReuseMatch';
import { discoverSharedLibrary } from './sharedLibraryCatalog';
import type { SharedLibraryEntry } from './sharedLibraryCatalog.types';
import type { ExistingLayout, PlannedLayout } from './layoutParts.types';
import type { RepoModuleCatalog } from './moduleCatalog.types';

async function planOnPage(
	page: Page,
	design: Design,
	ctx: { root: string; run: string; kind: BuildKind; input: ProposalInput }
) {
	const { root, run, kind, input } = ctx;
	const { name } = input;
	const at = { run, pageHeaders: readAppSettings(root).pageHeaders };
	const boards = await capture(page, design, 'artboards', at);
	const library = await capture(page, design, 'library', at);
	const primary = boards[0];
	const prep = await preparePageLayouts({ page, root, name, run }, design, boards);
	const { picture: board, elements, layouts } = primary;
	const libNames = design.library.map((l) => l.name);
	const sharedLibrary = await discoverSharedLibrary(root, libNames);
	const stages = await runDesignStages(
		input,
		run,
		[{ ...primary, sharedLibrary }, ...boards.slice(1)],
		library
	);
	await saveRenderedArtboard(run, design.artboards[0], primary);
	const session = { input, run, attempts: stages.steps };
	const review = await reviewPlanParts(
		{ page, session, board, elements, layouts, sharedLibrary },
		stages
	);
	const listed = [stages.main.sections, stages.shared.components] as const;
	const change = await planChange({
		root,
		name,
		kind,
		design,
		page,
		session,
		board: board.bytes,
		pictures: review.pictures,
		listed
	});
	const merged = {
		pictures: [review.pictures[0], ...prep.layoutCrops.pictures, ...review.pictures.slice(1)],
		visual: [review.visual[0], ...prep.layoutCrops.visual, ...review.visual.slice(1)],
		sizes: await planSizePictures({ page, run, name, design, boards, review, stages })
	};
	await writeFile(join(run, 'visual-review.json'), JSON.stringify(merged.visual, null, 2) + '\n');
	return savePlan({ ...ctx, ...prep, change, layouts, sharedLibrary }, design, stages, merged);
}
export async function generateDesignPlan(
	name: string,
	root: string,
	{
		budget,
		kind = 'page',
		verbose = false,
		replies,
		feedback
	}: { budget: number; kind?: BuildKind; verbose?: boolean; replies?: string; feedback?: string }
) {
	const design = await readPageDesign(root, name, kind);
	const run = await newPlanRun(root, name, replies);
	const cwd = await mkdtemp(join(tmpdir(), 'harness-plan-model-'));
	const input = { name, cwd, budget, verbose, replies, feedback };
	try {
		return await inspectPlanBoard(root, '<html></html>', (page) =>
			planOnPage(page, design, { root, run, kind, input })
		);
	} finally {
		await rm(cwd, { recursive: true, force: true });
	}
}
async function savePlan(
	ctx: {
		root: string;
		run: string;
		input: ProposalInput;
		change?: ChangePlan;
		layouts: PlannedLayout[];
		existingLayouts: ExistingLayout[];
		sharedLibrary?: SharedLibraryEntry[];
		repoModules: RepoModuleCatalog;
	},
	design: Design,
	stages: Awaited<ReturnType<typeof runDesignStages>>,
	review: SizedReview
) {
	const { root, run, input, change, layouts, existingLayouts, repoModules } = ctx;
	const { name, replies, feedback } = input;
	const otherPlans = await discoverOtherPlans(root, name);
	applyPlannedSharedMatches(stages, review, otherPlans.shared);
	stages.crops = review.pictures;
	const base = designResult(name, design, stages, relative(root, run));
	const data = settlePlannedModules(stages.data.data, repoModules, otherPlans.modules);
	const result = { ...base, layout: formatLayouts(layouts), data, change, sizes: review.sizes };
	const tableText = formatDesignOnlyPlan(result);
	await writeFile(join(run, 'plan.txt'), tableText + '\n');
	await writeFile(join(run, 'plan.md'), formatDesignOnlyPlan(result, true) + '\n');
	await runPartsSheetReview(run, name, { input, run, attempts: stages.steps }, result);
	result.generation.costUsd = stages.steps.reduce((sum, s) => sum + s.costUsd, 0);
	result.generation.minutes = stages.steps.reduce((sum, s) => sum + s.minutes, 0);
	const hasRepoModules = repoModules.allPaths.size > 0;
	const checked = await checkDesignPlan(
		run,
		{ ...result, existingLayouts, sharedLibrary: ctx.sharedLibrary, hasRepoModules },
		tableText,
		review.visual
	);
	const check = change ? { ...checked, change: checkChangePlan(change) } : checked;
	await writeFile(join(run, 'check.json'), JSON.stringify(check, null, 2) + '\n');
	const inputs = {
		manifest: design.manifest,
		artboards: design.artboards,
		library: design.library,
		existingLayouts,
		...(feedback ? { reviewFeedback: feedback } : {})
	};
	const proposal = { data: stages.data, main: stages.main, shared: stages.shared };
	await writeFile(
		join(run, 'run.json'),
		JSON.stringify({ result, check, inputs, proposal, crops: result.pictures }, null, 2) + '\n'
	);
	if (!replies) await publishRun(root, run, result.imageFolder);
	return result;
}
export function designResult(
	name: string,
	design: Design,
	stages: Awaited<ReturnType<typeof runDesignStages>>,
	imageFolder: string
) {
	const { data, main, shared, crops, steps } = stages;
	const pictures = crops.map(({ bytes: _, ...p }) => p);
	const picture = new Map(pictures.map((p) => [p.name, p.file]));
	const mainPicture = new Map(
		pictures.filter((p, i) => i > 0 && p.file.startsWith('main-')).map((p) => [p.name, p.file])
	);
	const sharedPicture = new Map(
		pictures.filter((p, i) => i > 0 && p.file.startsWith('shared-')).map((p) => [p.name, p.file])
	);
	const generation = {
		steps,
		minutes: steps.reduce((sum, s) => sum + s.minutes, 0),
		costUsd: steps.reduce((sum, s) => sum + s.costUsd, 0),
		artboard: design.artboards[0].path,
		artboardBlob: design.artboards[0].blob
	};
	return {
		mode: 'plan',
		workflow: planWorkflow,
		basis: 'approved design',
		name,
		designRevision: design.revision,
		approvalItem: design.approvalItem,
		imageFolder,
		pictures,
		generation,
		main: [
			{ name, description: 'The complete approved page.', usedBy: [], image: crops[0].file },
			...main.sections.map((p) => ({
				name: p.name,
				description: p.description,
				usedBy: [name],
				image: (mainPicture.get(p.name) ?? picture.get(p.name))!
			}))
		],
		shared: shared.components.map((p) => ({
			name: p.name,
			description: p.description,
			usedBy: p.usedBy,
			decision: p.decision,
			designMatch: p.library || null,
			...(p.plannedBy ? { plannedBy: p.plannedBy } : {}),
			image: (sharedPicture.get(p.name) ?? picture.get(p.name))!,
			...(p.sizeVariants?.length ? { sizeVariants: p.sizeVariants } : {}),
			...(p.styleVariants?.length ? { styleVariants: p.styleVariants } : {})
		})),
		data: data.data.map((d) => ({ ...d, status: 'Implied by design' }))
	};
}
