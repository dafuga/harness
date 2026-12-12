import { lstatSync, readFileSync } from 'node:fs';
import { isAbsolute, normalize, sep } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { PNG } from 'pngjs';
import { z } from 'zod';
import type { FactoryRunTally } from './factoryRun.types';
import type { FactoryStepRun } from './factoryRunStep.types';

const directory = 'output/build-plans/<name>/run-*';
const sheet = 'generated parts sheet';
const pictures = 'multi-size responsive pictures';
const writer = 'filesystem.write-plan:write-plan';
const sheets = new WeakMap<FactoryRunTally, { file: string; path: string; png: string }>();

function invalid(): never {
	throw Object.assign(new Error('Missing or mismatched UI plan image evidence.'), {
		code: 'INVALID_INPUT'
	});
}

function image(png: string) {
	if (png.length > 45_000_000) invalid();
	const bytes = Buffer.from(png, 'base64');
	if (bytes.length < 33 || bytes.toString('base64') !== png) invalid();
	const width = bytes.readUInt32BE(16);
	const height = bytes.readUInt32BE(20);
	if (width < 2 || height < 2 || width * height > 32_000_000) invalid();
	try {
		PNG.sync.read(bytes, { checkCRC: true });
	} catch {
		invalid();
	}
	return { bytes, width, height };
}

// A tally belongs to one run. An attempted action alone cannot establish that the host wrote it.
function observeSave(run: FactoryStepRun): FactoryStepRun {
	const { tally, outsideAdapter } = run.deps;
	sheets.delete(tally);
	const deps = { ...run.deps };
	deps.outsideAdapter = async (family, action, request) => {
		const reply = await outsideAdapter(family, action, request);
		const { path, content, encoding } = request;
		if (
			family + ':' + action !== writer ||
			typeof path !== 'string' ||
			!path.endsWith('/parts-sheet.png')
		)
			return reply;
		sheets.delete(tally);
		if (
			reply.ok === true &&
			typeof reply.path === 'string' &&
			encoding === 'base64' &&
			typeof content === 'string'
		)
			sheets.set(tally, { path, file: reply.path, png: content });
		return reply;
	};
	return { ...run, deps };
}

function checkFile(file: string, path: string, png: string) {
	if (
		!isAbsolute(file) ||
		normalize(file) !== file ||
		!file.endsWith(sep + 'files' + sep + normalize(path))
	)
		invalid();
	const { bytes } = image(png);
	try {
		const stat = lstatSync(file);
		if (
			!stat.isFile() ||
			stat.nlink !== 1 ||
			stat.size !== bytes.length ||
			!readFileSync(file).equals(bytes)
		)
			invalid();
	} catch {
		invalid();
	}
}

function savedDirectory(input: Record<string, unknown>) {
	const receipts = input['step-receipts'];
	const dir = input[directory];
	if (
		typeof dir !== 'string' ||
		!/^output\/build-plans\/[\w][\w.-]*\/[Rr][Uu][Nn]-[\w.-]+$/.test(dir)
	)
		invalid();
	if (
		!Array.isArray(receipts) ||
		receipts
			.slice()
			.reverse()
			.find((s) => s.stepId === 'save-plan')?.status !== 'passed'
	)
		invalid();
	return dir;
}

function currentSheet({ input, deps: { tally } }: FactoryStepRun) {
	const dir = savedDirectory(input);
	const saved = sheets.get(tally);
	if (!saved) invalid();
	const last = tally.actions
		.slice()
		.reverse()
		.find((a) => a.stepId === 'save-plan' && a.action === writer);
	if (
		!last ||
		last.mock ||
		last.request.path !== dir + '/parts-sheet.png' ||
		saved.path !== last.request.path ||
		saved.png !== last.request.content ||
		last.request.encoding !== 'base64'
	)
		invalid();
	checkFile(saved.file, saved.path, saved.png);
	const result = { png: saved.png };
	if (input[sheet] !== undefined && !isDeepStrictEqual(input[sheet], result)) invalid();
	return result;
}

const captures = z
	.array(
		z.object({
			id: z.string().trim().min(1),
			width: z.number(),
			height: z.number(),
			png: z.string(),
			format: z.literal('png').optional()
		})
	)
	.length(3);

function currentPictures(input: Record<string, unknown>) {
	const rows = input[pictures];
	if (!isDeepStrictEqual(rows, input['artboard captures'])) invalid();
	for (const alias of ['final pictures', 'finalPictures']) {
		if (input[alias] !== undefined && !isDeepStrictEqual(input[alias], rows)) invalid();
	}
	const parsed = captures.safeParse(rows);
	if (!parsed.success || new Set(parsed.data.map((row) => row.id)).size !== 3) invalid();
	for (const board of parsed.data) {
		const { width, height } = image(board.png);
		if (width !== board.width || height !== board.height) invalid();
	}
	return rows;
}

/** Bind live UI plan vision inputs at the step boundary. Replay uses its scripted evidence. */
export function planVisionRun(run: FactoryStepRun): FactoryStepRun {
	const { step, mock } = run.deps;
	if (mock) return run;
	if (step.id === 'save-plan') return step.outputs?.includes(directory) ? observeSave(run) : run;
	const inputs = step.inputs ?? [];
	if (step.id === 'review-parts-sheet' && inputs.includes(sheet))
		return { ...run, input: { ...run.input, [sheet]: currentSheet(run) } };
	if (step.id === 'check-tables-and-pictures' && inputs.includes('final pictures'))
		return { ...run, input: { ...run.input, 'final pictures': currentPictures(run.input) } };
	return run;
}
