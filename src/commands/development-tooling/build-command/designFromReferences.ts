// @harness-uid u_kw7hf3onif
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join, relative } from 'node:path';
import { ExpectedCliError } from '../../../core/errors';
import { DesignCanvasService } from '../../../services/planning-collaboration/design-canvas-service/DesignCanvasService';
import { renderDesign } from '../../planning-collaboration/design-command/renderDesign';
import { proposeDesignPlan, stageSession } from './designPlanProposal';
import { modelPictures } from './designPlanPictures';
import { loadChromium } from '../../../services/planning-collaboration/design-canvas-service/loadChromium';
import {
	checkArtboard,
	readReferences,
	referenceArtboard,
	referencePrompt,
	referenceSizes
} from './designReferenceArtboards';
import type { BuildKind, BuildOptions } from './buildStages.types';
import type { Drawn, DrawnDesign } from './designFromReferences.types';
import type { ReferencePicture } from './designReferenceArtboards.types';

const canvasName = (name: string) =>
	name
		.replace(/([a-z0-9])([A-Z])/g, '$1-$2')
		.replace(/[^A-Za-z0-9]+/g, '-')
		.replace(/^-|-$/g, '')
		.toLowerCase();

/** Draw desktop and phone artboards from approved pictures, cheapest model first, for review. */
export async function designFromReferences(kind: BuildKind, name: string, options: BuildOptions) {
	const budget = referenceBudget(options);
	const root = process.cwd(),
		started = performance.now();
	const pictures = await readReferences(root, options.reference ?? []);
	const folder = join(root, 'output/design-pages', encodeURIComponent(name));
	await mkdir(folder, { recursive: true });
	const run = await mkdtemp(join(folder, 'run-'));
	const cwd = await mkdtemp(join(tmpdir(), 'harness-design-model-'));
	try {
		const session = stageSession({ name, cwd, budget }, run);
		const images = await shrunkPictures(root, pictures, run);
		const drawn: Drawn = {};
		for (const layout of ['desktop', 'phone'] as const) {
			const prompt = await referencePrompt(root, 'the ' + kind + ' ' + name, pictures, layout);
			const step = { stage: layout, schema: referenceArtboard, prompt, images };
			drawn[layout] = await proposeDesignPlan(session, step, checkArtboard(layout));
		}
		const canvas = canvasName(name);
		const saved = await saveArtboards(root, canvas, name, drawn);
		const receipt: DrawnDesign = {
			mode: 'design',
			status: 'review',
			page: name,
			canvas,
			...saved,
			references: pictures.map(({ path, sha256 }) => ({ path, sha256 })),
			attempts: session.attempts,
			costUsd: session.attempts.reduce((sum, a) => sum + a.costUsd, 0),
			minutes: (performance.now() - started) / 60000,
			run: relative(root, run)
		};
		await writeFile(join(run, 'run.json'), JSON.stringify(receipt, null, 2) + '\n');
		return options.json || options.verbose ? receipt : formatDrawn(receipt);
	} finally {
		await rm(cwd, { recursive: true, force: true });
	}
}

function referenceBudget(options: BuildOptions) {
	if (options.mock || process.env.HARNESS_BUILD_MOCK === '1')
		throw new ExpectedCliError('Drawing from references needs a live model. Mock mode made none.');
	if (options.goal || options.from)
		throw new ExpectedCliError('--reference takes only the target name and its pictures.');
	const budget = Number(options.budgetUsd ?? 3);
	if (!Number.isFinite(budget) || budget <= 0)
		throw new ExpectedCliError('Design budget must be positive.');
	return budget;
}

/** The provider gate counts picture bytes as text, so send the plan's small JPEG copies. */
async function shrunkPictures(root: string, pictures: ReferencePicture[], run: string) {
	const browser = await (await loadChromium(root)).launch();
	try {
		const page = await browser.newPage();
		const inputs = pictures.map((p) => ({ ...p, name: basename(p.path), file: '', x: 0, y: 0 }));
		return (await modelPictures(page, inputs, run, 'reference')).map((p) => p.bytes);
	} finally {
		await browser.close();
	}
}

async function saveArtboards(root: string, canvas: string, name: string, drawn: Drawn) {
	const service = new DesignCanvasService(root);
	if (!service.names().includes(canvas)) service.create(canvas, name + ': drawn from references');
	const existing = service.manifest(canvas).artboards.map((a) => a.file);
	const artboards = (['desktop', 'phone'] as const).map((key) => {
		const board = key === 'desktop' ? 'Desktop' : 'Phone';
		const artboard = drawn[key]!;
		const change = { ...artboard, size: referenceSizes[key] };
		const file = existing.includes(board + '.html')
			? service.update(canvas, board, change)
			: service.add(canvas, board, change);
		return { name: board, title: artboard.title, path: relative(root, file) };
	});
	const pictures: string[] = [];
	for (const { name: artboard } of artboards)
		for (const picture of await renderDesign(service, canvas, { theme: 'light', artboard }))
			pictures.push(relative(root, picture));
	return { artboards, pictures };
}

function formatDrawn(receipt: DrawnDesign) {
	return [
		receipt.page + ' — drawn for review (USD ' + receipt.costUsd.toFixed(2) + ')',
		'Model | Attempt | USD | Minutes',
		'--- | --- | --- | ---',
		...receipt.attempts.map(
			(a) =>
				a.model + ' | ' + a.attempt + ' | ' + a.costUsd.toFixed(3) + ' | ' + a.minutes.toFixed(1)
		),
		'',
		'Artboard | Source | Picture',
		'--- | --- | ---',
		...receipt.artboards.map((a, i) => a.name + ' | ' + a.path + ' | ' + receipt.pictures[i]),
		'',
		'Look at the pictures, then ask for approval of designs/' + receipt.canvas + '.'
	].join('\n');
}
