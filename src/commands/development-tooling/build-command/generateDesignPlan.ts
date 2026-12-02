// @harness-uid u_kw7hf3onif
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { tmpdir } from 'node:os';
import type { Page } from '@playwright/test';
import { inspectPlanBoard } from './designPlanArtboard';
import { savePicture } from './designPlanPictures';
import { runDesignStages } from './designPlanStages';
import type { BuildKind } from './buildStages.types';
import { checkDesignPlan } from './checkDesignPlan';
import { formatDesignOnlyPlan } from './designOnlyPlan';
import { reviewDesignCrops } from './reviewDesignCrops';
import { renderedCropBoxes } from './designCropCandidates';
import { readPageDesign } from './pageDesignManifest';

type Design = Awaited<ReturnType<typeof readPageDesign>>;
async function capture(page: Page, design: Design, kind: 'artboards' | 'library', run: string) {
	const pictures = [];
	for (const [i, item] of design[kind].entries()) {
		await page.setContent(await design.tree.read(item.path), { waitUntil: 'load' });
		const size = await page
			.locator('meta[name="artboard-size"]')
			.first()
			.getAttribute('content', { timeout: 1000 })
			.catch(() => null);
		const bounds = /^(\d{2,4})x(\d{2,4})$/i.exec(size ?? '');
		await page.setViewportSize(
			bounds
				? { width: Number(bounds[1]), height: Number(bounds[2]) }
				: { width: 1440, height: 900 }
		);
		const image = await page.screenshot({ animations: 'disabled' });
		pictures.push(
			await savePicture(
				run,
				(kind === 'artboards' ? 'artboard' : 'library') + '-' + i + '.png',
				item.name,
				image
			)
		);
	}
	return pictures;
}
export async function generateDesignPlan(
	name: string,
	root: string,
	budget: number,
	kind: BuildKind = 'page'
) {
	const design = await readPageDesign(root, name, kind);
	const folder = join(root, 'output/build-plans', encodeURIComponent(name));
	await mkdir(folder, { recursive: true });
	const run = await mkdtemp(join(folder, 'run-'));
	const cwd = await mkdtemp(join(tmpdir(), 'harness-plan-model-'));
	try {
		return await inspectPlanBoard(root, '<html></html>', async (page) => {
			const boards = await capture(page, design, 'artboards', run);
			const library = await capture(page, design, 'library', run);
			const input = { name, cwd, budget };
			const stages = await runDesignStages(input, page, run, { boards, library });
			await page.setViewportSize({ width: boards[0].width, height: boards[0].height });
			await page.setContent(await design.tree.read(design.artboards[0].path), {
				waitUntil: 'load'
			});
			const review = await reviewDesignCrops(
				{
					page,
					session: { input, run, attempts: stages.steps },
					board: boards[0],
					boxes: await renderedCropBoxes(page)
				},
				stages.crops,
				[
					{ name, description: 'The whole primary page' },
					...stages.main.sections,
					...stages.shared.components
				]
			);
			return savePlan({ name, root, run }, design, stages, review);
		});
	} finally {
		await rm(cwd, { recursive: true, force: true });
	}
}
async function savePlan(
	{ name, root, run }: { name: string; root: string; run: string },
	design: Design,
	stages: Awaited<ReturnType<typeof runDesignStages>>,
	review: Awaited<ReturnType<typeof reviewDesignCrops>>
) {
	stages.crops = review.pictures;
	const result = designResult(name, design, stages, relative(root, run));
	const tableText = formatDesignOnlyPlan(result);
	await writeFile(join(run, 'plan.txt'), tableText + '\n');
	const check = { ...(await checkDesignPlan(run, result, tableText)), visual: review.visual };
	await writeFile(join(run, 'check.json'), JSON.stringify(check, null, 2) + '\n');
	const inputs = {
		manifest: design.manifest,
		artboards: design.artboards,
		library: design.library
	};
	await writeFile(
		join(run, 'run.json'),
		JSON.stringify(
			{
				result,
				check,
				inputs,
				proposal: { data: stages.data, main: stages.main, shared: stages.shared },
				crops: result.pictures
			},
			null,
			2
		) + '\n'
	);
	return result;
}
const workflow = [
	{ step: 0, operation: 'Load approved design', executor: 'code' },
	{ step: 1, operation: 'Infer non-visual needs', executor: 'model' },
	{ step: 2, operation: 'Identify page sections', executor: 'model' },
	{ step: 3, operation: 'Compare shared designs', executor: 'model' },
	{ step: 4, operation: 'Capture pictured parts', executor: 'code' },
	{ step: 5, operation: 'Render tables', executor: 'code' },
	{
		step: 6,
		operation: 'Check picture content and final tables',
		executor: 'code and vision model'
	}
];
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
		workflow,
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
			image: picture.get(p.name)!
		})),
		data: data.data.map((d) => ({ ...d, status: 'Implied by design' }))
	};
}
