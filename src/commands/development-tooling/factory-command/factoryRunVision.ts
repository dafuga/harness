import { lstatSync, readFileSync } from 'node:fs';
import { isAbsolute, normalize, sep } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { PNG } from 'pngjs';
import { z } from 'zod';
import { assertSheetImages } from './factoryRunSheetEvidence';
import { verifiedSheetRows } from './factoryRunSheetRows';
import type { FactoryRunTally } from './factoryRun.types';
import type { FactoryStepRun } from './factoryRunStep.types';

const directory = 'output/build-plans/<name>/run-*';
const sheet = 'generated parts sheet';
const pictures = 'multi-size responsive pictures';
const writer = 'filesystem.write-plan:write-plan';
const write = z.object({
	ok: z.literal(true),
	file: z.string(),
	path: z.string(),
	content: z.string()
});
const sheets = new WeakMap<
	FactoryRunTally,
	{ sheet: z.infer<typeof write>; plan: z.infer<typeof write> }
>();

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
		return { bytes, width, height, pixels: PNG.sync.read(bytes, { checkCRC: true }) };
	} catch {
		return invalid();
	}
}

// A tally belongs to one run. An attempted action alone cannot establish that the host wrote it.
function observeSave(run: FactoryStepRun): FactoryStepRun {
	const { tally, outsideAdapter } = run.deps;
	sheets.delete(tally);
	const deps = { ...run.deps };
	let plan: z.infer<typeof write> | undefined;
	deps.outsideAdapter = async (family, action, request) => {
		const reply = await outsideAdapter(family, action, request);
		const { path, content, encoding } = request;
		if (family + ':' + action !== writer || typeof path !== 'string') return reply;
		const saved = write.safeParse({ ok: reply.ok, file: reply.path, path, content }).data;
		if (path.endsWith('/plan.json')) {
			sheets.delete(tally);
			plan = encoding === 'utf-8' ? saved : undefined;
		}
		if (path.endsWith('/parts-sheet.png')) {
			sheets.delete(tally);
			if (saved && plan && encoding === 'base64') sheets.set(tally, { sheet: saved, plan });
		}
		return reply;
	};
	return { ...run, deps };
}

function checkFile({ file, path }: z.infer<typeof write>, bytes: Buffer) {
	if (
		!isAbsolute(file) ||
		normalize(file) !== file ||
		!file.endsWith(sep + 'files' + sep + normalize(path))
	)
		invalid();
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

function checkAction(
	action: FactoryRunTally['actions'][number] | undefined,
	saved: z.infer<typeof write>,
	path: string,
	encoding: string
) {
	if (
		!action ||
		action.mock ||
		action.request.path !== path ||
		saved.path !== path ||
		saved.content !== action.request.content ||
		action.request.encoding !== encoding
	)
		invalid();
}

function currentSheet({ input, deps: { tally } }: FactoryStepRun) {
	const dir = savedDirectory(input);
	const saved = sheets.get(tally);
	if (!saved) invalid();
	const writes = tally.actions.filter((a) => a.stepId === 'save-plan' && a.action === writer);
	checkAction(writes.at(-2), saved.plan, dir + '/plan.json', 'utf-8');
	checkAction(writes.at(-1), saved.sheet, dir + '/parts-sheet.png', 'base64');
	const png = saved.sheet.content;
	const decoded = image(png);
	checkFile(saved.sheet, decoded.bytes);
	checkFile(saved.plan, Buffer.from(saved.plan.content));
	const result = { png };
	if (input[sheet] !== undefined && !isDeepStrictEqual(input[sheet], result)) invalid();
	const rows = verifiedSheetRows(
		input,
		{ dir, json: saved.plan.content },
		decoded.pixels,
		(value) => image(value).pixels
	);
	assertSheetImages(decoded.pixels, rows, input['union bounding box crops']);
	return { [sheet]: result, 'parts sheet rows': rows };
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
		return { ...run, input: { ...run.input, ...currentSheet(run) } };
	if (step.id === 'check-tables-and-pictures' && inputs.includes('final pictures'))
		return { ...run, input: { ...run.input, 'final pictures': currentPictures(run.input) } };
	return run;
}
