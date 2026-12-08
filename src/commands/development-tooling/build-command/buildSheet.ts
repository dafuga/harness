// @harness-uid u_kw7hf3onif
import { mkdir, readdir, readFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { sheetHtml, sheetVerdict, sheetWidth } from './buildSheetHtml';
import { pageBands } from './buildSheetPage';
import { roundCoders } from './buildRoundCoder';
import { partStem } from './buildTaskInput';
import { activeParts } from './buildTaskSelect';
import { inspectPlanBoard } from './designPlanArtboard';
import type {
	SheetBand,
	SheetPartName,
	SheetPicture,
	SheetRequest,
	SheetRounds,
	SheetSource,
	SheetVerdict
} from './buildSheet.types';
import type { PublishedPlan, TaskBuild, TaskBuildStage } from './buildTask.types';

/** Chromium draws no picture taller than this; a taller sheet is refused, never cut short. */
const tallest = 16_000;

/** A PNG file as a sheet picture; undefined when it is missing or is no PNG. */
export async function sheetPicture(file: string): Promise<SheetPicture | undefined> {
	const bytes = await readFile(file).catch(() => undefined);
	if (!bytes || bytes.length < 24 || bytes.toString('latin1', 1, 4) !== 'PNG') return undefined;
	const src = 'data:image/png;base64,' + bytes.toString('base64');
	return { src, width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

/** A part's verdict file as the sheet shows it; undefined when the tester left none. */
async function verdict(tested: string, stem: string): Promise<SheetVerdict | undefined> {
	const text = await readFile(join(tested, `${stem}.json`), 'utf8').catch(() => undefined);
	if (text === undefined) return undefined;
	try {
		return sheetVerdict(JSON.parse(text));
	} catch {
		return { ...sheetVerdict(undefined), lines: ['the tester verdict file is not valid JSON'] };
	}
}

/**
 * The built part alone, looked for in the tester folder as it is now. The picture proof's own
 * picture comes first: the part on its crop's backdrop with the crop's room, so it compares with
 * the crop pixel for pixel. An older verdict has only the example; one that names no picture
 * falls back to the part's pictures left in the folder.
 */
async function builtPicture(tested: string, stem: string, report: SheetVerdict) {
	const left = report.screenshots.length
		? []
		: (await readdir(tested).catch(() => [] as string[]))
				.filter((name) => name.startsWith(`${stem}.`) && name.endsWith('.png'))
				.sort();
	const named = [report.built ?? '', ...report.screenshots, ...left]
		.filter(Boolean)
		.map((path) => basename(path));
	const kinds = ['.built-', '.example-', ''];
	const ordered = kinds.flatMap((kind) => named.filter((file) => file.includes(kind)));
	// The picture the verdict names comes first: a layout with a slot names its whole render.
	for (const name of [...named.slice(0, report.built ? 1 : 0), ...ordered]) {
		const shown = await sheetPicture(join(tested, name));
		if (shown) return shown;
	}
	return undefined;
}

/** A worker's failure in plain words: the stopped call is named by its limit, not by its program. */
function plainReason(detail: string) {
	const said = detail.replace(/^worker failed:\s*/i, '').replace(/\.$/, '');
	if (/^Task CLI timed out$/i.test(said)) return 'stopped at the call limit';
	return said.replace(/^Task CLI timed out: it /i, '');
}

/**
 * Pure: what a part's receipt rows tell the sheet: who wrote its rounds and, when every worker
 * round failed, why the last one did and how many there were. A part with no worker round, or
 * with one that passed, has no failure: the tester's verdict alone marks it.
 */
export function sheetRounds(stages: TaskBuildStage[]): SheetRounds {
	const coders = roundCoders(stages);
	const rounds = stages.filter((row) => row.stage === 'code');
	const wrote = coders ? { coders } : {};
	if (!rounds.length || rounds.some((row) => row.result !== 'fail')) return wrote;
	const judged = stages.some((row) => row.stage === 'tester') ? '' : '; never judged';
	const count = `${rounds.length} round${rounds.length === 1 ? '' : 's'}`;
	return { ...wrote, failed: `${plainReason(rounds.at(-1)!.detail)}, ${count}${judged}` };
}

async function band(source: SheetSource, part: SheetPartName): Promise<SheetBand> {
	const report = await verdict(source.tested, part.stem);
	const design = part.image ? await sheetPicture(join(source.plan, part.image)) : undefined;
	// A picture without a verdict is an earlier round's: it is not this build's part.
	const built = report && (await builtPicture(source.tested, part.stem, report));
	const { kind, verdict: said, unjudged, lines, flags } = report ?? sheetVerdict(undefined);
	// No tester verdict and every worker round failed: the part failed, for the reason of its rounds.
	const stopped = said || !part.failed ? undefined : part.failed;
	const shown = Object.fromEntries(
		Object.entries({ verdict: stopped ? 'fail' : said, design, built, flags }).filter(
			([, value]) => value
		)
	);
	const reasons = stopped ? [stopped, ...lines] : lines;
	return { name: part.name, kind: kind ?? part.kind, unjudged, lines: reasons, ...shown };
}

/** Every part's crop, verdict and built picture, read from the plan run and tester folders. */
export async function readSheetBands(source: SheetSource): Promise<SheetBand[]> {
	const groups = await Promise.all(
		source.parts.map(async (part) => {
			const bands =
				part.kind === 'page'
					? ((await pageBands(source, part, sheetPicture)) ?? [await band(source, part)])
					: [await band(source, part)];
			return part.coders ? bands.map((one) => ({ ...one, coders: part.coders })) : bands;
		})
	);
	return groups.flat();
}

/**
 * Draw the sheet with the Chromium the build already reads designs with and write it as one PNG.
 * Nothing is rerun: only the files the plan and the tester left are read.
 */
export async function writeBuildSheet(request: SheetRequest): Promise<string> {
	const html = sheetHtml(request.title, await readSheetBands(request));
	await mkdir(dirname(request.out), { recursive: true });
	if (request.libs) process.env.LD_LIBRARY_PATH ??= request.libs;
	await inspectPlanBoard(request.root, html, async (page) => {
		await page.setViewportSize({ width: sheetWidth, height: 900 });
		const height = Math.ceil((await page.locator('body').boundingBox())?.height ?? 0);
		if (height > tallest)
			throw new Error(`The sheet is ${height}px tall; one picture holds at most ${tallest}px.`);
		// The picture is as tall as the sheet: a short sheet does not end in an empty page.
		await page.setViewportSize({ width: sheetWidth, height: Math.max(1, height) });
		await page.screenshot({ path: request.out, fullPage: true });
	});
	return request.out;
}

/** Where a build's tester keeps its verdicts; a build without a judge gets the same folder. */
const testedFolder = (root: string, build: TaskBuild, plan: PublishedPlan) =>
	build.judge?.out ?? join(root, '.cache/harness/part-tester', plan.name, basename(plan.folder));

/** The sheet of one build: the parts it was asked to build, written beside the tester's verdicts. */
export function buildSheetRequest(root: string, build: TaskBuild, plan: PublishedPlan) {
	const tested = testedFolder(root, build, plan);
	const parts = activeParts(build).map((part) => ({
		...{ name: part.name, kind: part.kind, image: part.image, stem: partStem(part) },
		...sheetRounds(part.stages)
	}));
	const request: SheetRequest = {
		...{ title: plan.name, root, plan: join(root, plan.folder), tested, parts },
		out: join(tested, 'sheet.png'),
		...(build.judge?.libs ? { libs: build.judge.libs } : {})
	};
	return request;
}
