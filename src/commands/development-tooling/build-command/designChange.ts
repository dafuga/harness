// @harness-uid u_kw7hf3onif
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join, relative } from 'node:path';
import type { Browser } from '@playwright/test';
import { ExpectedCliError } from '../../../core/errors';
import { DesignCanvasService } from '../../../services/planning-collaboration/design-canvas-service/DesignCanvasService';
import { loadChromium } from '../../../services/planning-collaboration/design-canvas-service/loadChromium';
import { renderDesign } from '../../planning-collaboration/design-command/renderDesign';
import type { BuildKind, BuildOptions } from './buildStages.types';
import type {
	ApprovedBoard,
	Changed,
	ChangedDesign,
	ChangeMeasure,
	ChangeRun
} from './designChange.types';
import { approvedBase, requireApproved } from './designChangeBase';
import { changeCheck } from './designChangeChecks';
import { diffPicture } from './designChangePicture';
import {
	changeAsked,
	changeEdits,
	changePrompt,
	editedHtml,
	formatChanged
} from './designChangeRequest';
import {
	mockDesign,
	readRecording,
	recordedAnswers,
	recordedCall,
	writePendingChange,
	writeRecording
} from './designChangeRecord';
import type { Recording } from './designChangeRecord.types';
import { checkArtboard } from './designReferenceArtboards';
import type { ReferenceLayout } from './designReferenceArtboards.types';
import { climb } from './designReferenceDrawing';
import type { DrawSession } from './designReferenceDrawing.types';
import { renderedCheck, shrunkPictures } from './designReferenceRender';

/** An artboard this narrow is drawn first by the phone's model; tablets start with the desktop's. */
const stageOf = (board: ApprovedBoard): ReferenceLayout =>
	board.size.width <= 600 ? 'phone' : 'desktop';

/** Draw one artboard's change: a failed check is tried once more, then climbs a model rung. */
async function changeBoard(
	browser: Browser,
	session: DrawSession,
	board: ApprovedBoard,
	asked: { prompt: string; change: string; sheets: Buffer[] }
): Promise<Changed> {
	const { size } = board;
	const stage = stageOf(board);
	const approved = [{ ...board, ...size }];
	const [shown] = await shrunkPictures(browser, approved, { run: session.run, prefix: 'approved' });
	let measure: ChangeMeasure | undefined;
	let passed = 0;
	const images = [shown, ...asked.sheets];
	const step = { stage, prompt: asked.prompt, images, schema: changeEdits };
	let made = { title: board.title, html: board.html };
	await climb(session, step, async (answer, n) => {
		made = { title: board.title, html: editedHtml(board.html, answer) };
		checkArtboard(stage, size)(made);
		const record = (measured: ChangeMeasure) => void (measure = measured);
		const compare = changeCheck(browser, board, { change: asked.change, record });
		const file = 'step-' + stage + '-' + n + '.png';
		await renderedCheck(browser, made, { size, run: session.run, file, compare });
		passed = n;
	});
	const picture = await readFile(join(session.run, 'step-' + stage + '-' + passed + '.png'));
	return { board, made, picture, ...measure! };
}

/** Draw every artboard's change in its own run folder: from the recording in mock mode. */
async function drawChanges(
	tools: { browser: Browser; session: DrawSession; recording?: Recording },
	boards: ApprovedBoard[],
	asked: { target: string; change: string; sheets: Buffer[] }
) {
	const { browser, session, recording } = tools;
	const changed: Changed[] = [];
	const answers: Recording['answers'] = {};
	for (const board of boards) {
		const run = join(session.run, board.name);
		await mkdir(run);
		const call = recording && recordedCall(recording.answers[board.path] ?? [], board.path);
		const prompt = changePrompt(asked.target, board, asked);
		// The copy shares the attempts, so the budget and the receipt span every artboard.
		const own: DrawSession = { ...session, run, call };
		const drawn = changeBoard(browser, own, board, { ...asked, prompt }).catch((error: unknown) => {
			if (!(error instanceof ExpectedCliError)) throw error;
			throw new ExpectedCliError(board.name + ': ' + error.message);
		});
		changed.push(await drawn);
		answers[board.path] = await recordedAnswers(run, stageOf(board));
	}
	return { changed, answers };
}

/** Write the changed artboards over the approved ones, each with its old | new picture. */
async function saveChanged(browser: Browser, run: ChangeRun, changed: Changed[]) {
	const service = new DesignCanvasService(run.root);
	const saved = { pictures: [] as string[], diffs: [] as string[] };
	for (const { board, made, picture, regions } of changed) {
		service.update(board.canvas, board.name, { html: made.html, size: board.size });
		const shot = { old: board.bytes, drawn: picture, size: board.size, regions, mock: run.mock };
		const diff = await diffPicture(browser, shot);
		const beside = join(service.folder(board.canvas), 'diff-' + board.name + '.png');
		await writeFile(join(run.folder, basename(beside)), diff);
		await writeFile(beside, diff);
		saved.diffs.push(relative(run.root, beside));
		const options = { theme: 'light', artboard: board.name };
		for (const written of await renderDesign(service, board.canvas, options))
			saved.pictures.push(relative(run.root, written));
	}
	return saved;
}

/** Draw, save and describe one change; the caller owns the browser and the folders. */
async function changedDesign(browser: Browser, run: ChangeRun, session: DrawSession) {
	const { root, name, change, recording } = run;
	const { base, boards, sheets } = await approvedBase(browser, { ...run, run: run.folder });
	const asked = { target: 'the ' + run.kind + ' ' + name, change, sheets };
	const { changed, answers } = await drawChanges({ browser, session, recording }, boards, asked);
	const { pictures, diffs } = await saveChanged(browser, run, changed);
	const mock = run.mock ? ({ mock: true } as const) : {};
	const canvas = boards[0].canvas;
	const pending = { version: 1, page: name, change, base, diffs: diffs.map((d) => basename(d)) };
	const files = boards.map((board) => basename(board.path));
	await writePendingChange(root, canvas, { ...pending, ...mock, version: 1 }, files);
	if (!recording) await writeRecording(run.folder, { page: name, change, answers });
	const receipt: Omit<ChangedDesign, 'minutes'> = {
		mode: 'design',
		operation: 'change',
		status: 'review',
		...mock,
		page: name,
		canvas,
		change,
		base,
		artboards: boards.map(({ name: board, title, path }) => ({ name: board, title, path })),
		pictures,
		diffs,
		results: changed.map(({ board, texts, regions, style }) => ({
			artboard: board.name,
			path: board.path,
			texts,
			regions,
			style
		})),
		attempts: session.attempts,
		costUsd: session.attempts.reduce((sum, a) => sum + a.costUsd, 0),
		run: relative(root, run.folder)
	};
	return receipt;
}

/**
 * Redraw the approved design of a target with one asked change: every approved artboard, at its
 * pinned revision, is redrawn with only that change and measured against itself. The artboards
 * are rewritten in place for review, each with an old | new picture. In mock mode the answers of
 * an earlier run are replayed and no model is called.
 */
export async function designChange(
	kind: BuildKind,
	name: string,
	options: BuildOptions
): Promise<ChangedDesign | string> {
	const { change, budget } = changeAsked(options);
	const root = process.cwd();
	const started = performance.now();
	await requireApproved(root, name, kind);
	const recording = mockDesign(options) ? await readRecording(name, change) : undefined;
	if (recording)
		console.error('MOCK design change: recorded answers are replayed, no model is called.');
	const parent = join(root, 'output/design-pages', encodeURIComponent(name));
	await mkdir(parent, { recursive: true });
	const folder = await mkdtemp(join(parent, 'run-'));
	const cwd = await mkdtemp(join(tmpdir(), 'harness-design-model-'));
	// One browser stays open until the last model call ends, as when drawing from references.
	const browser = await (await loadChromium(root)).launch();
	try {
		const session: DrawSession = { cwd, run: folder, budget, model: options.model, attempts: [] };
		const run = { root, name, kind, change, folder, recording, mock: Boolean(recording) };
		const drawn = await changedDesign(browser, run, session);
		const receipt = { ...drawn, minutes: (performance.now() - started) / 60000 };
		await writeFile(join(folder, 'run.json'), JSON.stringify(receipt, null, 2) + '\n');
		return options.json || options.verbose ? receipt : formatChanged(receipt);
	} finally {
		await browser.close();
		await rm(cwd, { recursive: true, force: true });
	}
}
