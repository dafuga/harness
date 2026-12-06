// @harness-uid u_kw7hf3onif
import { mkdir, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { DesignCanvasService } from '../../../services/planning-collaboration/design-canvas-service/DesignCanvasService';
import { drawArtboard } from './designReferenceDrawing';
import { largestFills, pictureFills } from './designReferenceFills';
import { referenceFailure, renderedCheck, shrunkPictures } from './designReferenceRender';
import {
	checkArtboard,
	layoutPictures,
	layoutReference,
	layoutSize,
	referenceLayouts,
	referencePrompt
} from './designReferenceArtboards';
import type { Drawn, DrawTools, LayoutAsk } from './designFromReferences.types';

/** A folder that keeps the run's evidence, and an empty one the model calls work in. */
export async function runFolders(root: string, name: string) {
	const folder = join(root, 'output/design-pages', encodeURIComponent(name));
	await mkdir(folder, { recursive: true });
	return {
		run: await mkdtemp(join(folder, 'run-')),
		cwd: await mkdtemp(join(tmpdir(), 'harness-design-model-'))
	};
}

function layoutStepPrompt(prompt: string, layout: string, ask: LayoutAsk) {
	if (ask.fix) return `${prompt}\n\n${ask.fix}`;
	if (ask.existingHtml)
		return `${prompt}\n\nExisting ${layout} artboard to rework:\n${ask.existingHtml}`;
	return prompt;
}

/**
 * Draw one layout from its own pictures, or from the request when there are none, then check it as
 * a canvas file and as a picture. `fix` carries what a self-check found in the last drawing.
 */
export async function drawLayout(ask: LayoutAsk, tools: DrawTools) {
	const { root, target, layout, pictures, brief } = ask;
	const { session, browser } = tools;
	const { run } = session;
	const size = layoutSize(pictures, layout);
	const shown = layoutPictures(pictures, layout);
	const own = ask.compare ? layoutReference(pictures, layout) : undefined;
	const fills = own && (await pictureFills(browser, own.bytes, size));
	const reference = own && fills && { bytes: own.bytes, fills };
	const asked = { layout, size, brief, fills: fills && largestFills(fills) };
	const prompt = await referencePrompt(root, target, shown, asked);
	const images = await shrunkPictures(browser, shown, { run, prefix: 'reference-' + layout });
	const compare = reference
		? (_: unknown, picture: Buffer) => referenceFailure(browser, picture, size, reference)
		: undefined;
	const step = {
		stage: layout,
		...(ask.model ? { model: ask.model } : {}),
		prompt: layoutStepPrompt(prompt, layout, ask),
		images
	};
	const artboard = await drawArtboard(session, step, async (made) => {
		checkArtboard(layout, size)(made);
		const file = 'step-' + (session.attempts.length + 1) + '-' + layout + '.png';
		await renderedCheck(browser, made, { size, run, file, compare });
	});
	return { ...artboard, size };
}

/** The canvas names its boards Desktop, Tablet and Phone. */
export const boardName = (layout: string) => layout[0].toUpperCase() + layout.slice(1);

/** Write the drawn layouts into a canvas under `canvasRoot`; paths are told from `root`. */
export function saveArtboards(
	{ root, canvasRoot }: { root: string; canvasRoot: string },
	{ canvas, name }: { canvas: string; name: string },
	drawn: Drawn
) {
	const service = new DesignCanvasService(canvasRoot);
	if (!service.names().includes(canvas)) service.create(canvas, name + ': drawn for review');
	const existing = service.manifest(canvas).artboards.map((a) => a.file);
	return referenceLayouts.map((key) => {
		const board = boardName(key);
		const artboard = drawn[key]!;
		const change = { title: artboard.title, html: artboard.html, size: artboard.size };
		const file = existing.includes(board + '.html')
			? service.update(canvas, board, change)
			: service.add(canvas, board, change);
		const size = artboard.size.width + 'x' + artboard.size.height;
		return { name: board, title: artboard.title, size, path: relative(root, file) };
	});
}
