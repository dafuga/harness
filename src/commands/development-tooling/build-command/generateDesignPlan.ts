// @harness-uid u_kw7hf3onif
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { tmpdir } from 'node:os';
import type { Page } from '@playwright/test';
import { inspectPlanBoard } from './designPlanArtboard';
import { savePicture } from './designPlanPictures';
import { runDesignStages } from './designPlanStages';
import { readPageDesign } from './pageDesignManifest';

type Design = Awaited<ReturnType<typeof readPageDesign>>;
async function capture(
	page: Page,
	design: Design,
	items: Design['artboards'],
	prefix: string,
	run: string
) {
	const pictures = [];
	for (const [i, item] of items.entries()) {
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
		pictures.push(await savePicture(run, prefix + '-' + i + '.png', item.name, image));
	}
	return pictures;
}
export async function generateDesignPlan(name: string, root: string, budget: number) {
	const design = await readPageDesign(root, name);
	const folder = join(root, 'output/build-plans', encodeURIComponent(name));
	await mkdir(folder, { recursive: true });
	const run = await mkdtemp(join(folder, 'run-'));
	const cwd = await mkdtemp(join(tmpdir(), 'harness-plan-model-'));
	try {
		return await inspectPlanBoard(root, '<html></html>', async (page) => {
			const boards = await capture(page, design, design.artboards, 'artboard', run);
			const library = await capture(page, design, design.library, 'library', run);
			const stages = await runDesignStages({ name, cwd, budget }, page, run, { boards, library });
			const result = designResult(name, design, stages, relative(root, run));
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
						inputs,
						proposal: { data: stages.data, main: stages.main, shared: stages.shared },
						crops: result.pictures
					},
					null,
					2
				) + '\n'
			);
			return result;
		});
	} finally {
		await rm(cwd, { recursive: true, force: true });
	}
}
function designResult(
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
			designMatch: p.library || null,
			image: picture.get(p.name)!
		})),
		data: data.data.map((d) => ({ ...d, status: 'Implied by design' }))
	};
}
