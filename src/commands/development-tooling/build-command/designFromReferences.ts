// @harness-uid u_kw7hf3onif
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { ExpectedCliError } from '../../../core/errors';
import { DesignCanvasService } from '../../../services/planning-collaboration/design-canvas-service/DesignCanvasService';
import { renderDesign } from '../../planning-collaboration/design-command/renderDesign';
import { drawingReviewer, reviewRows } from './designDrawingReview';
import type { DrawingReview } from './designDrawingReview.types';
import { spentUsd } from './designMeasuredCall';
import { drawArtboard, rungsFrom } from './designReferenceDrawing';
import { largestFills, pictureFills } from './designReferenceFills';
import { referenceFailure, renderedCheck, shrunkPictures } from './designReferenceRender';
import { drawStyled } from './designFromStyle';
import { loadChromium } from '../../../services/planning-collaboration/design-canvas-service/loadChromium';
import {
	checkArtboard,
	layoutPictures,
	layoutReference,
	layoutSize,
	readReferences,
	referenceLayouts,
	referencePrompt
} from './designReferenceArtboards';
import type { BuildKind, BuildOptions } from './buildStages.types';
import type {
	BlockedDesign,
	Drawn,
	DrawnDesign,
	DrawRunTotals,
	DrawTools
} from './designFromReferences.types';
import type { ReferencePicture } from './designReferenceArtboards.types';
import type { DrawSession } from './designReferenceDrawing.types';
import { checkSources, isStyled, styleSources } from './designStyleInputs';
import { drawnCanvasName } from './drawnDesignApproval';

/** Whether a design is drawn from pictures: redrawn from its own, or styled after others. */
export const drawsDesign = (options: BuildOptions): boolean =>
	Boolean(options.reference?.length) || isStyled(options);

/** A folder that keeps the run's evidence, and an empty one the model calls work in. */
async function runFolders(root: string, name: string) {
	const folder = join(root, 'output/design-pages', encodeURIComponent(name));
	await mkdir(folder, { recursive: true });
	return {
		run: await mkdtemp(join(folder, 'run-')),
		cwd: await mkdtemp(join(tmpdir(), 'harness-design-model-'))
	};
}

/**
 * Draw desktop and phone artboards for review, climbing a model rung on a failure: redrawn from
 * the page's own approved pictures, or in the look of style pictures with the old screen's content.
 * A run that ends without a drawing keeps a blocked receipt, and prints it when JSON is asked for.
 */
export async function designFromReferences(kind: BuildKind, name: string, options: BuildOptions) {
	const budget = referenceBudget(options);
	const root = process.cwd(),
		started = performance.now();
	const pictures = await readReferences(root, options.reference ?? []);
	const sources = isStyled(options) ? await styleSources(root, options) : undefined;
	const { run, cwd } = await runFolders(root, name);
	// One browser stays open until the last model call ends: a provider request made after a
	// browser closed in this process never reaches the provider.
	const browser = await (await loadChromium(root)).launch();
	const reviews: DrawingReview[] = [];
	const session: DrawSession = { cwd, run, budget, model: options.model, attempts: [], reviews };
	const totals = (): DrawRunTotals => ({
		attempts: session.attempts,
		reviews,
		costUsd: spentUsd(session),
		minutes: (performance.now() - started) / 60000,
		run: relative(root, run)
	});
	try {
		const tools = { session, browser };
		const target = 'the ' + kind + ' ' + name;
		const { drawn, ...made } = sources
			? await drawStyled(root, target, sources, tools)
			: { drawn: await drawLayouts(root, target, pictures, tools) };
		const canvas = drawnCanvasName(name);
		const saved = await saveArtboards(root, canvas, name, drawn);
		const receipt: DrawnDesign = {
			mode: 'design',
			status: 'review',
			page: name,
			canvas,
			...saved,
			references: pictures.map(({ path, sha256 }) => ({ path, sha256 })),
			...made,
			...totals()
		};
		await writeFile(join(run, 'run.json'), JSON.stringify(receipt, null, 2) + '\n');
		return options.json || options.verbose ? receipt : formatDrawn(receipt);
	} catch (error) {
		return await blockedDesign(error, { name, json: options.json, folder: run, totals });
	} finally {
		await browser.close();
		await rm(cwd, { recursive: true, force: true });
	}
}

/**
 * The receipt of a run a refusal ended: why it stopped, what was tried and what was spent, kept in
 * run.json. It is returned for printing when JSON was asked for; otherwise the refusal is thrown.
 */
async function blockedDesign(
	error: unknown,
	run: { name: string; json?: boolean; folder: string; totals: () => DrawRunTotals }
) {
	if (!(error instanceof ExpectedCliError)) throw error;
	const receipt: BlockedDesign = {
		mode: 'design',
		status: 'blocked',
		page: run.name,
		reason: error.message,
		...run.totals()
	};
	await writeFile(join(run.folder, 'run.json'), JSON.stringify(receipt, null, 2) + '\n');
	if (!run.json) throw error;
	return receipt;
}

/** Each layout is drawn from its own pictures, then checked as a canvas file and as a picture. */
async function drawLayouts(
	root: string,
	target: string,
	pictures: ReferencePicture[],
	tools: DrawTools
) {
	const drawn: Drawn = {};
	const { session, browser } = tools;
	const { run } = session;
	const style = layoutReference(pictures, 'desktop')?.bytes;
	const review = drawingReviewer(tools, { target, style });
	for (const layout of referenceLayouts) {
		const size = layoutSize(pictures, layout);
		const shown = layoutPictures(pictures, layout);
		const own = layoutReference(pictures, layout);
		const fills = own && (await pictureFills(browser, own.bytes, size));
		const reference = own && fills && { bytes: own.bytes, fills };
		const asked = { layout, size, fills: fills && largestFills(fills) };
		const prompt = await referencePrompt(root, target, shown, asked);
		const images = await shrunkPictures(browser, shown, { run, prefix: 'reference-' + layout });
		const compare = reference
			? (_: unknown, picture: Buffer) => referenceFailure(browser, picture, size, reference)
			: undefined;
		const step = { stage: layout, prompt, images };
		const artboard = await drawArtboard(session, step, async (made, n) => {
			checkArtboard(layout, size)(made);
			const file = 'step-' + layout + '-' + n + '.png';
			return review(layout, n, await renderedCheck(browser, made, { size, run, file, compare }));
		});
		drawn[layout] = { ...artboard, size };
	}
	return drawn;
}

function referenceBudget(options: BuildOptions) {
	if (options.mock || process.env.HARNESS_BUILD_MOCK === '1')
		throw new ExpectedCliError('Drawing from references needs a live model. Mock mode made none.');
	checkSources(options);
	const budget = Number(options.budgetUsd ?? 3);
	if (!Number.isFinite(budget) || budget <= 0)
		throw new ExpectedCliError('Design budget must be positive.');
	rungsFrom(options.model, 'desktop');
	return budget;
}

async function saveArtboards(root: string, canvas: string, name: string, drawn: Drawn) {
	const service = new DesignCanvasService(root);
	if (!service.names().includes(canvas)) service.create(canvas, name + ': drawn from references');
	const existing = service.manifest(canvas).artboards.map((a) => a.file);
	const artboards = referenceLayouts.map((key) => {
		const board = key === 'desktop' ? 'Desktop' : 'Phone';
		const artboard = drawn[key]!;
		const change = { title: artboard.title, html: artboard.html, size: artboard.size };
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
		'Layout | Model | Try | Result | USD | Minutes',
		'--- | --- | --- | --- | --- | ---',
		...receipt.attempts.map((a) =>
			[a.stage, a.model, a.try, a.outcome, a.costUsd.toFixed(3), a.minutes.toFixed(1)].join(' | ')
		),
		...reviewRows(receipt.reviews),
		'',
		'Artboard | Source | Picture',
		'--- | --- | ---',
		...receipt.artboards.map((a, i) => a.name + ' | ' + a.path + ' | ' + receipt.pictures[i]),
		'',
		'Look at the pictures, then ask for approval of designs/' + receipt.canvas + '.'
	].join('\n');
}
