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
import type { DesignPicture } from './designPlanPictures';
import { runDesignStages } from './designPlanStages';
import type { BuildKind } from './buildStages.types';
import { checkDesignPlan } from './checkDesignPlan';
import type { Visual } from './checkDesignPlan.types';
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
	const { name, replies } = input;
	const at = { run, pageHeaders: readAppSettings(root).pageHeaders };
	const boards = await capture(page, design, 'artboards', at);
	const library = await capture(page, design, 'library', at);
	const primary = boards[0];
	const { existingLayouts, layoutCrops, repoModules } = await preparePageLayouts(
		{ page, root, name, run },
		design,
		boards
	);
	const sharedLibrary = await discoverSharedLibrary(root, design.library.map((l) => l.name));
	const stageBoards = [{ ...primary, sharedLibrary }, ...boards.slice(1)];
	const stages = await runDesignStages(input, run, stageBoards, library);
	await saveRenderedArtboard(run, design.artboards[0], primary);
	const session = { input, run, attempts: stages.steps };
	const review = await reviewPlanParts(
		{ page, session, board: primary.picture, elements: primary.elements, layouts: primary.layouts, sharedLibrary },
		stages
	);
	const drawn = {
		board: primary.picture.bytes,
		pictures: review.pictures,
		listed: [stages.main.sections, stages.shared.components] as const
	};
	const change = await planChange({ root, name, kind, design, page, session, ...drawn });
	const merged = {
		pictures: [review.pictures[0], ...layoutCrops.pictures, ...review.pictures.slice(1)],
		visual: [review.visual[0], ...layoutCrops.visual, ...review.visual.slice(1)]
	};
	await writeFile(join(run, 'visual-review.json'), JSON.stringify(merged.visual, null, 2) + '\n');
	return savePlan(
		{
			name,
			root,
			run,
			change,
			layouts: primary.layouts,
			existingLayouts,
			sharedLibrary,
			repoModules,
			replies,
			feedback: input.feedback
		},
		design,
		stages,
		merged
	);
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
		name: string;
		root: string;
		run: string;
		change?: ChangePlan;
		layouts: PlannedLayout[];
		existingLayouts: ExistingLayout[];
		sharedLibrary?: SharedLibraryEntry[];
		repoModules: RepoModuleCatalog;
		replies?: string;
		feedback?: string;
	},
	design: Design,
	stages: Awaited<ReturnType<typeof runDesignStages>>,
	review: { pictures: DesignPicture[]; visual: Visual[] }
) {
	const { name, root, run, change, layouts, existingLayouts, repoModules } = ctx;
	stages.crops = review.pictures;
	const base = designResult(name, design, stages, relative(root, run));
	const data = settlePlannedModules(stages.data.data, repoModules);
	const result = { ...base, layout: formatLayouts(layouts), data, change };
	const tableText = formatDesignOnlyPlan(result);
	await writeFile(join(run, 'plan.txt'), tableText + '\n');
	await writeFile(join(run, 'plan.md'), formatDesignOnlyPlan(result, true) + '\n');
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
		...(ctx.feedback ? { reviewFeedback: ctx.feedback } : {})
	};
	const proposal = { data: stages.data, main: stages.main, shared: stages.shared };
	await writeFile(
		join(run, 'run.json'),
		JSON.stringify({ result, check, inputs, proposal, crops: result.pictures }, null, 2) + '\n'
	);
	if (!ctx.replies) await publishRun(root, run, result.imageFolder);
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
				image: picture.get(p.name)!
			}))
		],
		shared: shared.components.map((p) => ({
			name: p.name,
			description: p.description,
			usedBy: p.usedBy,
			decision: p.decision,
			designMatch: p.library || null,
			image: picture.get(p.name)!,
			...(p.sizeVariants?.length ? { sizeVariants: p.sizeVariants } : {}),
			...(p.styleVariants?.length ? { styleVariants: p.styleVariants } : {})
		})),
		data: data.data.map((d) => ({ ...d, status: 'Implied by design' }))
	};
}
