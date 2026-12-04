// @harness-uid u_kw7hf3onif
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { isVisualRow, offPictureRows, rowKinds } from './part-tester/partEyeKinds';
import { eyeNotRunStart, isEyeNote } from './part-tester/partEyeLines';
import { slotPlaceWhy } from './part-tester/partEyeSlot';
import { eyeTier } from './part-tester/partEyeTier';
import type { EyeOutcome, EyePorts } from './part-tester/partEyeReview.types';
import type { PartReport, RowFailure } from './part-tester/partTester.types';
import type { RejudgeRow } from './eyeRejudge.types';

const label = (folder: string) => `${basename(dirname(folder))}/${basename(folder)}`;
const firstLine = (error: unknown) =>
	(error instanceof Error ? error.message : String(error)).split('\n')[0];

/**
 * A stored verdict as tier 1 left it. One an eye review already settled gets its
 * tolerated rows back among the failures and loses that review's notes, so it is judged again
 * from the same rows.
 */
function tierOneReport(stored: PartReport): PartReport {
	const report = { ...stored };
	delete report.eyeReview;
	delete report.tolerated;
	const failures = [...stored.failures, ...(stored.tolerated ?? [])];
	const notes = (stored.notes ?? []).filter((note) => !isEyeNote(note));
	return { ...report, failures, notes, verdict: failures.length ? 'fail' : 'pass' };
}

/** The verdict a bundle stores; a file that is missing or is no part report is said so. */
async function storedReport(folder: string): Promise<PartReport> {
	const text = await readFile(join(folder, 'verdict.json'), 'utf8').catch(() => undefined);
	if (text === undefined) throw new Error('verdict.json cannot be read');
	const stored = JSON.parse(text) as Partial<PartReport> | null;
	if (typeof stored?.part !== 'string' || !Array.isArray(stored.failures))
		throw new Error('verdict.json is not a stored part report');
	return tierOneReport(stored as PartReport);
}

/** The build item a bundle belongs to, when its optional `failure.json` names one. */
async function bundleItem(folder: string): Promise<string | undefined> {
	try {
		const failure = JSON.parse(await readFile(join(folder, 'failure.json'), 'utf8')) as {
			item?: unknown;
		};
		return typeof failure.item === 'string' ? failure.item : undefined;
	} catch {
		return undefined;
	}
}

/** The phone pair a bundle may hold: rows measured at the phone size are judged on it. */
const phoneFiles = ['phone-design.png', 'phone-built.png'];
function bundlePhone(bundle: string) {
	const [design, built] = phoneFiles.map((name) => join(bundle, name));
	return existsSync(design) && existsSync(built) ? { phone: { design, built } } : {};
}

type Stored = Pick<PartReport, 'failures' | 'screenshots' | 'shell' | 'advisory'>;

/**
 * Why no eye can excuse a stored fail: a row no picture settles (a slot row says where its
 * slot sits), or rows measured at the phone size when the bundle has no phone pictures.
 */
function unexcused(tier1: Stored): string {
	const never = tier1.failures.filter((row) => !isVisualRow(row));
	const end = 'can never be excused by eye';
	if (never.length) {
		const counted = `${rowKinds(never)} row${never.length === 1 ? '' : 's'} ${end}`;
		const slot = never.some((row) => row.check === 'slot') && slotPlaceWhy(tier1);
		return slot ? `${slot}: ${counted}` : counted;
	}
	const off = offPictureRows(tier1);
	const sizes = [...new Set(off.map((row) => row.viewport))].join(', ');
	const are = off.length === 1 ? `row at ${sizes} is` : `rows at ${sizes} are`;
	return `${rowKinds(off)} ${are} not in the desktop pictures, and the bundle has no phone pictures (${phoneFiles.join(', ')}) to judge them by`;
}

/** What the tier's outcome means for a stored fail: its verdict, its reason and its rows. */
function settled(report: PartReport, outcome: EyeOutcome, tier1: RowFailure[]) {
	const none = { outcome: 'not-reviewable' as const, real: tier1, tolerated: [] };
	if (outcome === 'pass') return { ...none, reason: 'tier 1 passed: nothing to review' };
	if (outcome === 'unexcused')
		return { ...none, reason: unexcused({ ...report, failures: tier1 }) };
	const note = report.notes.filter((line) => line.startsWith(eyeNotRunStart)).at(-1);
	if (outcome === 'not-run' || !report.eyeReview)
		return { ...none, reason: note ?? 'eye review did not run' };
	const review = report.eyeReview;
	const rows = { real: report.failures, tolerated: report.tolerated ?? [] };
	return { outcome, reason: review.reason, review, ...rows };
}

/**
 * Re-judge one evidence bundle: its stored verdict is taken back to tier 1 and only the eye
 * review is run on it, with the bundle's own `design.png` and `built.png`, and its
 * `phone-design.png` and `phone-built.png` for rows measured at the phone size. Nothing is
 * built or rendered. A bundle without a readable verdict, with a row no eye can excuse, with a passed
 * tier 1 or without its picture pair is not reviewable, and says why.
 */
export async function rejudgeBundle(folder: string, ports: EyePorts): Promise<RejudgeRow> {
	const bundle = resolve(folder);
	const pictures = { design: join(bundle, 'design.png'), built: join(bundle, 'built.png') };
	const item = await bundleItem(bundle);
	const base = { bundle, name: label(bundle), ...(item ? { item } : {}), ...pictures };
	try {
		const report = await storedReport(bundle);
		const tier1 = report.failures;
		const outcome = await eyeTier(report, { ...ports, pictures, ...bundlePhone(bundle) });
		const { part, kind } = report;
		return { ...base, part, kind, kinds: rowKinds(tier1), ...settled(report, outcome, tier1) };
	} catch (error) {
		const unread = { part: basename(bundle), kind: 'unknown', kinds: 'none' };
		const none = { outcome: 'not-reviewable' as const, real: [], tolerated: [] };
		return { ...base, ...unread, ...none, reason: firstLine(error) };
	}
}

/** Re-judge bundles one after another, so a run's budget is spent in the order given. */
export async function rejudgeBundles(folders: string[], ports: EyePorts): Promise<RejudgeRow[]> {
	const rows: RejudgeRow[] = [];
	for (const folder of folders) rows.push(await rejudgeBundle(folder, ports));
	return rows;
}
