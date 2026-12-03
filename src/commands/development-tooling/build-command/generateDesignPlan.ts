// @harness-uid u_kw7hf3onif
import type { Design } from './generateDesignPlan.types';
import { mkdir, mkdtemp, rm, writeFile, readdir } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { EvidenceTreeAdapter } from '../../../adapters/verification-evidence/EvidenceTreeAdapter';
import { ExpectedCliError } from '../../../core/errors';
import { tmpdir } from 'node:os';
import type { Page } from '@playwright/test';
import { inspectPlanBoard, saveRenderedArtboard, showArtboard } from './designPlanArtboard';
import { savePicture } from './designPlanPictures';
import { runDesignStages } from './designPlanStages';
import type { BuildKind } from './buildStages.types';
import { checkDesignPlan } from './checkDesignPlan';
import { formatDesignOnlyPlan } from './designOnlyPlan';
import { reviewDesignCrops } from './reviewDesignCrops';
import { renderedCropBoxes } from './designCropCandidates';
import { readPageDesign } from './pageDesignManifest';
import { planChange } from './planChange';
import { checkChangePlan } from './checkChangePlan';
import type { ChangePlan } from './planChange.types';

async function capture(page: Page, design: Design, kind: 'artboards' | 'library', run: string) {
	const pictures = [];
	for (const [i, item] of design[kind].entries()) {
		const html = await design.tree.read(item.path);
		const viewport = await showArtboard(page, html);
		const image = await page.screenshot({ animations: 'disabled' });
		pictures.push({
			html,
			viewport,
			elements: await renderedCropBoxes(page),
			picture: await savePicture(
				run,
				(kind === 'artboards' ? 'artboard' : 'library') + '-' + i + '.png',
				item.name,
				image
			)
		});
	}
	return pictures;
}
export async function generateDesignPlan(
	name: string,
	root: string,
	{
		budget,
		kind = 'page',
		verbose = false
	}: { budget: number; kind?: BuildKind; verbose?: boolean }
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
			const input = { name, cwd, budget, verbose };
			const stages = await runDesignStages(input, run, boards, library);
			const primary = boards[0];
			await saveRenderedArtboard(run, design.artboards[0], primary);
			const review = await reviewDesignCrops(
				{
					page,
					session: { input, run, attempts: stages.steps },
					board: primary.picture,
					elements: primary.elements
				},
				[
					{ name, description: 'The entire primary page', file: primary.picture.file },
					...stages.main.sections.map((x, i) => ({ ...x, file: 'main-' + i + '.png' })),
					...stages.shared.components.map((x, i) => ({ ...x, file: 'shared-' + i + '.png' }))
				]
			);
			const session = { input, run, attempts: stages.steps };
			const listed = [stages.main.sections, stages.shared.components] as const;
			const drawn = { board: primary.picture.bytes, pictures: review.pictures, listed };
			const change = await planChange({ root, name, kind, design, page, session, ...drawn });
			return savePlan({ name, root, run, change }, design, stages, review);
		});
	} finally {
		await rm(cwd, { recursive: true, force: true });
	}
}
async function savePlan(
	{ name, root, run, change }: { name: string; root: string; run: string; change?: ChangePlan },
	design: Design,
	stages: Awaited<ReturnType<typeof runDesignStages>>,
	review: Awaited<ReturnType<typeof reviewDesignCrops>>
) {
	stages.crops = review.pictures;
	const result = { ...designResult(name, design, stages, relative(root, run)), change };
	const tableText = formatDesignOnlyPlan(result);
	await writeFile(join(run, 'plan.txt'), tableText + '\n');
	await writeFile(join(run, 'plan.md'), formatDesignOnlyPlan(result, true) + '\n');
	const checked = await checkDesignPlan(run, result, tableText, review.visual);
	const check = change ? { ...checked, change: checkChangePlan(change) } : checked;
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
	await publishRun(root, run, result.imageFolder);
	return result;
}
const workflow = [
	{ step: 0, operation: 'Load approved design', executor: 'code' },
	{ step: 1, operation: 'Infer non-visual needs', executor: 'model' },
	{ step: 2, operation: 'Identify page sections', executor: 'model' },
	{ step: 3, operation: 'Compare shared designs', executor: 'model' },
	{
		step: 4,
		operation: 'Select design elements and crop their exact union',
		executor: 'text model and code'
	},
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

async function publishRun(root: string, run: string, imageFolder: string) {
	const store = new EvidenceTreeAdapter(root);
	const source = await store.git.run(['rev-parse', 'HEAD']);
	const names = await readdir(run);
	const files = names.map((name) => ({
		path: imageFolder + '/' + name,
		content: { file: join(run, name) }
	}));
	const commit = await store.commit({
		parents: [source],
		files,
		message: 'chore: publish command-generated design plan'
	});
	const ref = 'refs/harness/build-plans/' + commit;
	if (!(await store.advance(ref, commit, undefined)))
		throw new ExpectedCliError('Could not publish the generated plan evidence.');
	await writeFile(
		join(run, 'publication.json'),
		JSON.stringify({ source, commit, ref, imageFolder }, null, 2) + '\n'
	);
}
