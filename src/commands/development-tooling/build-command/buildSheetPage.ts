// @harness-uid u_kw7hf3onif
import { readdir, readFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import type { SheetBand, SheetPartName, SheetPicture, SheetSource } from './buildSheet.types';
import { rowFailureLines } from './buildSheetHtml';
import { darkFile, isDarkFile, type SizeName, type ThemeName } from './designSizes';
import type { PartReport, RowFailure } from './part-tester/partTester.types';
import type { SizeVerdict } from './part-tester/partThemes.types';

type PictureReader = (file: string) => Promise<SheetPicture | undefined>;
type ViewKey = `${ThemeName}:${SizeName}`;
type RecordedView = { size?: SizeName; theme?: ThemeName; image?: string };

async function readJson<T>(file: string): Promise<T | undefined> {
	const text = await readFile(file, 'utf8').catch(() => undefined);
	if (text === undefined) return undefined;
	try {
		return JSON.parse(text) as T;
	} catch {
		return undefined;
	}
}

type RunSizes = {
	sizes?: { views?: RecordedView[] };
	result?: { sizes?: { views?: RecordedView[] } };
};

const runViewList = (run: RunSizes | undefined): RecordedView[] =>
	run?.sizes?.views ?? run?.result?.sizes?.views ?? [];

/** Design artboard filenames from `run.json` (`sizes.views` or `result.sizes.views`), by theme+size. */
async function recordedViews(plan: string): Promise<Map<ViewKey, string>> {
	const map = new Map<ViewKey, string>();
	const views = runViewList(await readJson<RunSizes>(join(plan, 'run.json')));
	for (const { size, theme, image } of views)
		if (size && theme && image) map.set(`${theme}:${size}`, image);
	return map;
}

/** Read a PNG's pixel dimensions (`WxH`) from its header without decoding the image. */
async function pngViewport(file: string): Promise<string | undefined> {
	const bytes = await readFile(file).catch(() => undefined);
	if (!bytes || bytes.length < 24 || bytes.toString('latin1', 1, 4) !== 'PNG') return undefined;
	return `${bytes.readUInt32BE(16)}x${bytes.readUInt32BE(20)}`;
}

/** Find an `artboard-N[.dark].png` in the plan folder whose dimensions match the verdict viewport. */
async function matchingArtboard(
	plan: string,
	viewport: string | undefined,
	theme: ThemeName
): Promise<string | undefined> {
	if (!viewport) return undefined;
	const files = (await readdir(plan).catch(() => [] as string[]))
		.filter(
			(name) =>
				/^artboard-\d+(?:\.dark)?\.png$/.test(name) && isDarkFile(name) === (theme === 'dark')
		)
		.sort();
	for (const name of files) if ((await pngViewport(join(plan, name))) === viewport) return name;
	return undefined;
}

async function designFor(
	source: { plan: string; part: SheetPartName; views: Map<ViewKey, string> },
	entry: SizeVerdict,
	readPicture: PictureReader
): Promise<SheetPicture | undefined> {
	const recorded = source.views.get(`${entry.theme}:${entry.size}`);
	if (recorded) {
		const picture = await readPicture(join(source.plan, recorded));
		if (picture) return picture;
	}
	if (entry.size === 'desktop') {
		const base = source.part.image ?? 'artboard-0.png';
		const file = entry.theme === 'dark' ? darkFile(base) : base;
		return readPicture(join(source.plan, file));
	}
	const found = await matchingArtboard(source.plan, entry.viewport, entry.theme);
	return found ? readPicture(join(source.plan, found)) : undefined;
}

/** Built screenshot for one `(size, theme)` of the assembled page. */
async function builtFor(
	source: { tested: string; stem: string; candidates: string[] },
	entry: SizeVerdict,
	readPicture: PictureReader
): Promise<SheetPicture | undefined> {
	const prefix = entry.theme === 'dark' ? `${source.stem}.dark.` : `${source.stem}.`;
	const themed = source.candidates.filter(
		(name) =>
			name.startsWith(prefix) &&
			name.endsWith('.png') &&
			(entry.theme === 'dark' || !name.startsWith(`${source.stem}.dark.`))
	);
	const tags = entry.size === 'desktop' ? ['built-', 'example-'] : [`${entry.size}-`];
	for (const tag of tags) {
		const match = themed.find((name) => name.startsWith(`${prefix}${tag}`));
		if (match) {
			const picture = await readPicture(join(source.tested, match));
			if (picture) return picture;
		}
	}
	return undefined;
}

const failureMatches = (row: RowFailure, entry: SizeVerdict) => {
	const theme: ThemeName = row.theme === 'dark' ? 'dark' : 'light';
	const size: SizeName = row.size ?? 'desktop';
	return theme === entry.theme && (row.check === 'render' || size === entry.size);
};

interface BandContext {
	design: { plan: string; part: SheetPartName; views: Map<ViewKey, string> };
	built: { tested: string; stem: string; candidates: string[] };
	failures: RowFailure[];
	unjudgedNotes: string[];
}

const omitDarkBand = (
	entry: SizeVerdict,
	design: SheetPicture | undefined,
	built: SheetPicture | undefined
) => entry.theme === 'dark' && entry.verdict === 'not judged' && !design && !built;

async function onePageBand(
	ctx: BandContext,
	entry: SizeVerdict,
	readPicture: PictureReader
): Promise<SheetBand | undefined> {
	const design = await designFor(ctx.design, entry, readPicture);
	const built = await builtFor(ctx.built, entry, readPicture);
	if (omitDarkBand(entry, design, built)) return undefined;
	const notes = entry.size === 'desktop' && entry.theme === 'light' ? ctx.unjudgedNotes : [];
	const matched = ctx.failures.filter((row) => failureMatches(row, entry));
	const verdict = entry.verdict === 'not judged' ? undefined : entry.verdict;
	return {
		...{ name: `${ctx.design.part.name} (${entry.size} · ${entry.theme})`, kind: 'page' },
		...{ unjudged: notes.length > 0, lines: rowFailureLines(matched, notes) },
		...(verdict ? { verdict } : {}),
		...(design ? { design } : {}),
		...(built ? { built } : {})
	};
}

/**
 * Multi-viewport and light/dark sheet bands for an assembled `kind: 'page'` part when its tester
 * report includes `sizes`. Returns `undefined` when no sized report exists so the caller falls
 * back to the single legacy band.
 */
export async function pageBands(
	source: SheetSource,
	part: SheetPartName,
	readPicture: PictureReader
): Promise<SheetBand[] | undefined> {
	const report = await readJson<PartReport>(join(source.tested, `${part.stem}.json`));
	if (!report?.sizes?.length) return undefined;
	const views = await recordedViews(source.plan);
	const dirFiles = (await readdir(source.tested).catch(() => [] as string[]))
		.filter((name) => name.endsWith('.png'))
		.sort();
	const shots = (report.screenshots ?? []).map((path) => basename(path));
	const ctx: BandContext = {
		design: { plan: source.plan, part, views },
		built: {
			tested: source.tested,
			stem: part.stem,
			candidates: [...new Set([...shots, ...dirFiles])]
		},
		failures: report.failures ?? [],
		unjudgedNotes: (report.notes ?? []).filter((note) => /look not judged/i.test(note))
	};
	const bands = (
		await Promise.all(report.sizes.map((entry) => onePageBand(ctx, entry, readPicture)))
	).filter((band): band is SheetBand => band !== undefined);
	return bands.length ? bands : undefined;
}
