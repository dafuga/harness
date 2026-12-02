// @harness-uid u_kw7hf3onif
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join, relative } from 'node:path';
import { ExpectedCliError } from '../../../core/errors';
import { DesignCanvasService } from '../../../services/planning-collaboration/design-canvas-service/DesignCanvasService';
import { renderDesign } from '../../planning-collaboration/design-command/renderDesign';
import type { Browser } from '@playwright/test';
import { drawArtboard, rungsFrom } from './designReferenceDrawing';
import { largestFills, pictureFills } from './designReferenceFills';
import { renderedCheck } from './designReferenceRender';
import { modelPictures } from './designPlanPictures';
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
import type { Drawn, DrawnDesign } from './designFromReferences.types';
import type { ReferencePicture } from './designReferenceArtboards.types';
import type { DrawSession } from './designReferenceDrawing.types';

const canvasName = (name: string) =>
	name
		.replace(/([a-z0-9])([A-Z])/g, '$1-$2')
		.replace(/[^A-Za-z0-9]+/g, '-')
		.replace(/^-|-$/g, '')
		.toLowerCase();

/** Draw desktop and phone artboards from approved pictures for review, climbing on a failure. */
export async function designFromReferences(kind: BuildKind, name: string, options: BuildOptions) {
	const budget = referenceBudget(options);
	const root = process.cwd(),
		started = performance.now();
	const pictures = await readReferences(root, options.reference ?? []);
	const folder = join(root, 'output/design-pages', encodeURIComponent(name));
	await mkdir(folder, { recursive: true });
	const run = await mkdtemp(join(folder, 'run-'));
	const cwd = await mkdtemp(join(tmpdir(), 'harness-design-model-'));
	// One browser stays open until the last model call ends: a provider request made after a
	// browser closed in this process never reaches the provider.
	const browser = await (await loadChromium(root)).launch();
	try {
		const session: DrawSession = { cwd, run, budget, model: options.model, attempts: [] };
		const drawn = await drawLayouts(root, 'the ' + kind + ' ' + name, pictures, {
			session,
			browser
		});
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
		await browser.close();
		await rm(cwd, { recursive: true, force: true });
	}
}

/** Each layout is drawn from its own pictures, then checked as a canvas file and as a picture. */
async function drawLayouts(
	root: string,
	target: string,
	pictures: ReferencePicture[],
	{ session, browser }: { session: DrawSession; browser: Browser }
) {
	const drawn: Drawn = {};
	const { run } = session;
	for (const layout of referenceLayouts) {
		const size = layoutSize(pictures, layout);
		const shown = layoutPictures(pictures, layout);
		const own = layoutReference(pictures, layout);
		const fills = own && (await pictureFills(browser, own.bytes, size));
		const reference = own && fills && { bytes: own.bytes, fills };
		const asked = { layout, size, fills: fills && largestFills(fills) };
		const prompt = await referencePrompt(root, target, shown, asked);
		const images = await shrunkPictures(browser, shown, { run, prefix: 'reference-' + layout });
		const artboard = await drawArtboard(session, { layout, prompt, images }, async (made, n) => {
			checkArtboard(layout, size)(made);
			const file = 'step-' + layout + '-' + n + '.png';
			await renderedCheck(browser, made, { size, run, file, reference });
		});
		drawn[layout] = { ...artboard, size };
	}
	return drawn;
}

function referenceBudget(options: BuildOptions) {
	if (options.mock || process.env.HARNESS_BUILD_MOCK === '1')
		throw new ExpectedCliError('Drawing from references needs a live model. Mock mode made none.');
	if (options.goal || options.from)
		throw new ExpectedCliError('--reference takes only the target name and its pictures.');
	const budget = Number(options.budgetUsd ?? 3);
	if (!Number.isFinite(budget) || budget <= 0)
		throw new ExpectedCliError('Design budget must be positive.');
	rungsFrom(options.model, 'desktop');
	return budget;
}

/** The provider gate counts picture bytes as text, so send small JPEG copies of the pictures. */
async function shrunkPictures(
	browser: Browser,
	pictures: ReferencePicture[],
	{ run, prefix }: { run: string; prefix: string }
) {
	const page = await browser.newPage();
	try {
		const inputs = pictures.map((p) => ({ ...p, name: basename(p.path), file: '', x: 0, y: 0 }));
		return (await modelPictures(page, inputs, run, prefix)).map((p) => p.bytes);
	} finally {
		await page.close();
	}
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
		'Layout | Model | Result | USD | Minutes',
		'--- | --- | --- | --- | ---',
		...receipt.attempts.map((a) =>
			[a.stage, a.model, a.outcome, a.costUsd.toFixed(3), a.minutes.toFixed(1)].join(' | ')
		),
		'',
		'Artboard | Source | Picture',
		'--- | --- | ---',
		...receipt.artboards.map((a, i) => a.name + ' | ' + a.path + ' | ' + receipt.pictures[i]),
		'',
		'Look at the pictures, then ask for approval of designs/' + receipt.canvas + '.'
	].join('\n');
}
