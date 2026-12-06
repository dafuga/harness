// @harness-uid u_kw7hf3onif
import { readdir, readFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import type { SheetBand, SheetPartName, SheetPicture, SheetSource } from './buildSheet.types';
import { failureLines } from './buildSheetHtml';
import { darkFile, isDarkFile, type SizeName, type ThemeName } from './designSizes';
import type { PartReport, RowFailure } from './part-tester/partTester.types';
import type { SizeVerdict } from './part-tester/partThemes.types';

type PictureReader = (file: string) => Promise<SheetPicture | undefined>;
type ViewKey = `${ThemeName}:${SizeName}`;

async function readJson<T>(file: string): Promise<T | undefined> {
	const text = await readFile(file, 'utf8').catch(() => undefined);
	if (text === undefined) return undefined;
	try {
		return JSON.parse(text) as T;
	} catch {
		return undefined;
	}
}

/** Design artboard filenames from `run.json` (`sizes.views` or `result.sizes.views`), by theme+size. */
async function recordedViews(plan: string): Promise<Map<ViewKey, string>> {
	const map = new Map<ViewKey, string>();
	const run = await readJson<{
		sizes?: { views?: { size?: SizeName; theme?: ThemeName; image?: string }[] };
		result?: { sizes?: { views?: { size?: SizeName; theme?: ThemeName; image?: string }[] } };
	}>(join(plan, 'run.json'));
	const views = run?.sizes?.views ?? run?.result?.sizes?.views ?? [];
	for (const view of views)
		if (view.size && view.theme && view.image) map.set(`${view.theme}:${view.size}`, view.image);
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
	const themed = source.candidates.filter((name) => {
		if (!name.startsWith(prefix) || !name.endsWith('.png')) return false;
		return entry.theme === 'dark' || !name.startsWith(`${source.stem}.dark.`);
	});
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
	const candidates = [
		...new Set([...(report.screenshots ?? []).map((path) => basename(path)), ...dirFiles])
	];
	const unjudgedNotes = (report.notes ?? []).filter((note) => /look not judged/i.test(note));
	const bands: SheetBand[] = [];
	const designCtx = { plan: source.plan, part, views };
	const builtCtx = { tested: source.tested, stem: part.stem, candidates };
	for (const entry of report.sizes) {
		const design = await designFor(designCtx, entry, readPicture);
		const built = await builtFor(builtCtx, entry, readPicture);
		if (entry.theme === 'dark' && entry.verdict === 'not judged' && !design && !built) continue;
		const isLightDesk = entry.size === 'desktop' && entry.theme === 'light';
		const matched = (report.failures ?? []).filter((row) => failureMatches(row, entry));
		const lines = failureLines(matched, isLightDesk ? unjudgedNotes : []);
		const verdict = entry.verdict === 'not judged' ? undefined : entry.verdict;
		bands.push({
			...{ name: `${part.name} (${entry.size} · ${entry.theme})`, kind: 'page' },
			...{ unjudged: isLightDesk && unjudgedNotes.length > 0, lines },
			...(verdict ? { verdict } : {}),
			...(design ? { design } : {}),
			...(built ? { built } : {})
		});
	}
	return bands.length ? bands : undefined;
}
