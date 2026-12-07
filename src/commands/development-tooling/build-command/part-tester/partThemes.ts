// @harness-uid u_kw7hf3onif
import type { BuildRows } from '../buildPartRows.types';
import { sizeName, sizeNames, themeNames, type SizeName, type ThemeName } from '../designSizes';
import { askedLayouts } from './partLayoutUse';
import { askedReused } from './partOwnRows';
import { askedCrop } from './partPicture';
import type { SizeVerdict, ThemesAsked, ThemePorts } from './partThemes.types';
import type { CheckFlags, PartJudgeInput, PartReport, RowFailure } from './partTester.types';

/** The size a part is judged at when the build fixed none, as the judge itself assumes. */
const wide = { width: 1440, height: 900 };
const view = ({ width, height }: { width: number; height: number }) => `${width}x${height}`;
/** Rules of the part's source hold at no size in particular. */
const sourced = new Set<RowFailure['check']>(['compose', 'scaffold']);

/**
 * Pure: the dark judgement of a part, when the build fixed its dark rows: the same part judged
 * on them, against their dark design picture, under names of its own. The layout parts and the
 * parts above a reused one are read from their dark rows too.
 */
export function darkInput(
	light: PartJudgeInput,
	fixed: BuildRows,
	{ flags, folder }: { flags: Pick<CheckFlags, 'layouts'> & { reused?: string }; folder: string }
): PartJudgeInput | undefined {
	const rows = light.rows.dark;
	if (!rows) return undefined;
	const night = { ...fixed, parts: fixed.parts.map((part) => part.dark ?? part) };
	const stem = `${light.stem}.dark`;
	return {
		...{ ...light, rows, stem, theme: 'dark' },
		picture: askedCrop(folder, rows, stem),
		layouts: askedLayouts(flags.layouts, night),
		reused: askedReused(flags.reused, night, rows.part)
	};
}

/**
 * Pure: the size a part is designed at: the desktop one, since the first approved artboard is the
 * desktop's whatever its width, except for a part only a phone artboard draws.
 */
const designSize = ({ rows }: PartJudgeInput): SizeName =>
	rows.view && sizeName(rows.view.width) === 'phone' ? 'phone' : 'desktop';

/** Why one size other than the part's design size is not judged, or nothing when it is. */
function unjudged({ kind, rows }: PartJudgeInput, size: SizeName, why: ThemesAsked['why']) {
	if (kind === 'component') return 'a component is judged at its design size alone';
	if (size === 'desktop') return 'the part is designed at a narrower size';
	if (rows[size]) return undefined;
	const reason = why[size] ?? `no ${size} artboard was read`;
	return size === 'phone' ? `only sideways scrolling is checked: ${reason}` : reason;
}

/** Pure: the verdict of one size in a theme's report. */
function atSize(
	input: PartJudgeInput,
	report: PartReport,
	{ size, theme, why }: { size: SizeName; theme: ThemeName; why: ThemesAsked['why'] }
): SizeVerdict {
	const design = input.rows.view ?? input.viewport ?? wide;
	const own = size === designSize(input);
	const failed = report.failures.filter((row) => {
		if (row.check === 'render') return true;
		return own ? !row.size && !sourced.has(row.check) : row.size === size;
	}).length;
	const left = own ? undefined : unjudged(input, size, why);
	const facts = size === 'desktop' ? undefined : input.rows[size];
	const where = own ? design : facts;
	const passed = left ? 'not judged' : 'pass';
	const verdict = failed ? 'fail' : passed;
	return {
		...{ size, theme, verdict, failures: failed },
		...(where ? { viewport: view(where) } : {}),
		...(left ? { why: left } : {})
	};
}

/** Pure: every size in both themes; a theme that was not judged says why at each. */
export function sizeVerdicts(
	asked: ThemesAsked,
	light: PartReport,
	dark?: PartReport
): SizeVerdict[] {
	return themeNames.flatMap((theme) => {
		const input = asked[theme];
		const report = theme === 'light' ? light : dark;
		return sizeNames.map((size): SizeVerdict => {
			if (input && report) return atSize(input, report, { size, theme, why: asked.why });
			const why = asked.why.dark ?? 'the build fixed no dark rows';
			return { size, theme, verdict: 'not judged', failures: 0, why };
		});
	});
}

/** The eye reviews of both themes as one: the dark one's words when it holds a row real. */
function oneReview(light: PartReport, dark: PartReport) {
	const night = dark.eyeReview;
	if (!night) return light.eyeReview;
	const costs = [light.eyeReview?.costUsd, night.costUsd].filter((cost) => cost !== undefined);
	const spent = costs.length ? { costUsd: costs.reduce((sum, cost) => sum + cost, 0) } : {};
	if (light.eyeReview && !dark.failures.length) return { ...light.eyeReview, ...spent };
	return { ...night, ...spent, reason: `In the dark theme: ${night.reason}` };
}

/** Pure: what only some reports carry, joined: one eye review, the tries and the dark sections. */
function bothExtras(light: PartReport, dark: PartReport): Partial<PartReport> {
	const review = oneReview(light, dark);
	const tried = (light.interacted ?? 0) + (dark.interacted ?? 0);
	return {
		...(review ? { eyeReview: review } : {}),
		...(tried ? { interacted: tried } : {}),
		...(dark.sections ? { darkSections: dark.sections } : {})
	};
}

/** Pure: the two themes' reports as the part's one verdict: it passes when both do. */
export function bothThemes(light: PartReport, dark?: PartReport): PartReport {
	if (!dark) return light;
	const night = (rows: RowFailure[]) => rows.map((row) => ({ ...row, theme: 'dark' as const }));
	const failures = [...light.failures, ...night(dark.failures)];
	const tolerated = [...(light.tolerated ?? []), ...night(dark.tolerated ?? [])];
	return {
		...light,
		...{ failures, verdict: failures.length ? 'fail' : 'pass' },
		...(tolerated.length ? { tolerated } : {}),
		...bothExtras(light, dark),
		notes: [...light.notes, ...dark.notes.map((note) => `dark: ${note}`)],
		screenshots: [...light.screenshots, ...dark.screenshots]
	};
}

/**
 * Judge a part in the light theme, then in the dark one when the build fixed its dark rows, each
 * with the check's source rules and eye review, and say what every size gave in both.
 */
export async function judgeThemes(asked: ThemesAsked, ports: ThemePorts): Promise<PartReport> {
	const once = async (input: PartJudgeInput) => {
		const report = await ports.judge(input);
		await ports.review(report, input);
		return report;
	};
	const light = await once(asked.light);
	const dark = asked.dark ? await once(asked.dark) : undefined;
	return { ...bothThemes(light, dark), sizes: sizeVerdicts(asked, light, dark) };
}

/** Pure: every size's verdict in one line for the worker and the receipt. */
export function sizesLine(report: Pick<PartReport, 'sizes'>): string[] {
	const { sizes } = report;
	if (!sizes) return [];
	const said = ({ size, verdict, failures }: SizeVerdict) =>
		`${size} ${verdict}${failures ? ` (${failures})` : ''}`;
	const themed = themeNames.map(
		(theme) =>
			`${theme}: ${sizes
				.filter((one) => one.theme === theme)
				.map(said)
				.join(', ')}`
	);
	return [`Sizes — ${themed.join('; ')}`];
}
