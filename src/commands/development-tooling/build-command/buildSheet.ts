// @harness-uid u_kw7hf3onif
import { mkdir, readdir, readFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { stoppedAtCallLimit } from './buildInfraRetry';
import { keptVerdictFacts, lastVerdictName, roundBefore } from './buildLastVerdict';
import { sheetHtml, sheetVerdict, sheetWidth } from './buildSheetHtml';
import { pageBands } from './buildSheetPage';
import { partLimitStop, roundCoders } from './buildRoundCoder';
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

/** The words a round stopped at the part limit is failed with: partLimitStop holds them. */
const partLimit = new RegExp(partLimitStop('\\d+'));

/** Pure: how the failed rounds ended, a count each: at the part limit, the call limit or otherwise. */
function roundWords(rounds: TaskBuildStage[]) {
	const late = rounds.filter((row) => partLimit.test(row.detail));
	const calls = rounds.filter((row) => stoppedAtCallLimit(row.detail));
	const rest = rounds.filter((row) => !late.includes(row) && !calls.includes(row));
	// The last other failure in plain words, without the program's name.
	const said = (rest.at(-1)?.detail ?? '').replace(/^worker failed:\s*/i, '').replace(/\.$/, '');
	const why = said.replace(/^Task CLI timed out: it /i, '').slice(0, 90);
	const kinds = [
		`${late.length} stopped at the part limit`,
		`${calls.length} stopped at the call limit`,
		`${rest.length} failed otherwise (${why})`
	].filter((words) => !words.startsWith('0 '));
	const count = `${rounds.length} round${rounds.length === 1 ? '' : 's'}`;
	return kinds.length > 1
		? `${count}: ${kinds.join(', ')}`
		: `${count} ${kinds[0].replace(/^\d+ /, '')}`;
}

/**
 * Pure: the last round the tester judged, in words, and its number when the build kept its failed
 * verdict: forgetVerdict keeps one only before a later round of a build whose rows carry steps.
 */
function judgedRound(stages: TaskBuildStage[]) {
	const at = stages.map((row) => row.stage).lastIndexOf('tester');
	if (at < 0) return { said: 'never judged' };
	const before = stages.slice(0, at).filter((row) => row.stage === 'code');
	const said = before.length ? `round ${before.length} judged` : 'judged before round 1';
	const failed = stages[at].result === 'fail' && /^judge /.test(stages[at].detail);
	const again = stages.slice(at).some((row) => row.stage === 'code');
	return failed && again && roundBefore({ stages: before })
		? { said, kept: before.length }
		: { said };
}

/**
 * Pure: what a part's receipt rows tell the sheet: who wrote its rounds and, when every worker
 * round failed, how many there were, how each ended and which the tester judged. A part with no
 * worker round, or with one that passed, has no failure: the tester's verdict alone marks it.
 */
export function sheetRounds(stages: TaskBuildStage[]): SheetRounds {
	const coders = roundCoders(stages);
	const rounds = stages.filter((row) => row.stage === 'code');
	const wrote = coders ? { coders } : {};
	if (!rounds.length || rounds.some((row) => row.result !== 'fail')) return wrote;
	const { said, ...kept } = judgedRound(stages);
	return { ...wrote, failed: `${roundWords(rounds)}; ${said}`, ...kept };
}

/**
 * What a part without a tester verdict shows of its failed rounds: their line and, when this
 * build kept the failed verdict of its last judged round, that round's failing rows and the
 * picture it names. The tester folder is named by the plan run: a kept verdict found there
 * without receipt rows that say this build kept one is an earlier build's and is not read.
 */
async function failedRounds(tested: string, stem: string, failed?: string, kept?: number) {
	if (!failed) return { lines: [] };
	const file = join(tested, lastVerdictName(stem));
	const text = kept ? await readFile(file, 'utf8').catch(() => undefined) : undefined;
	if (text === undefined) return { lines: [failed] };
	const { failed: count, rows, picture } = keptVerdictFacts(text);
	const built = picture ? await sheetPicture(join(tested, basename(picture))) : undefined;
	const rowed = count ? `: ${count} failing row${count === 1 ? '' : 's'}` : '';
	return { lines: [failed + rowed, ...rows], built, kept };
}

async function band(source: SheetSource, part: SheetPartName): Promise<SheetBand> {
	const report = await verdict(source.tested, part.stem);
	const design = part.image ? await sheetPicture(join(source.plan, part.image)) : undefined;
	// A picture without a verdict is an earlier round's: it is not this build's part.
	const shot = report && (await builtPicture(source.tested, part.stem, report));
	const { kind, verdict: said, unjudged, lines, flags } = report ?? sheetVerdict(undefined);
	// No tester verdict and every worker round failed: the part failed, for the reason of its rounds.
	// A report is newer than a kept verdict: only a part without one shows what the build kept.
	const [failed, last] = [said ? undefined : part.failed, report ? undefined : part.kept];
	const stopped = await failedRounds(source.tested, part.stem, failed, last);
	const verdictOf = stopped.lines.length ? 'fail' : said;
	const marks = { verdict: verdictOf, design, built: shot ?? stopped.built, flags };
	const shown = Object.fromEntries(
		Object.entries({ ...marks, kept: stopped.kept }).filter(([, value]) => value)
	);
	const reasons = [...stopped.lines, ...lines];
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
