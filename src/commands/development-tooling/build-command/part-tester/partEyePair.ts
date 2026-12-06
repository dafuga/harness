// @harness-uid u_kw7hf3onif
import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { coverSlot } from './partEyeSlot';
import type { EyePair, EyePorts } from './partEyeReview.types';
import { unpicturedWhy } from './partEyeWhy';
import type { PartReport } from './partTester.types';

/** One picture of the pair, or the reason there is no pair to show a reviewer. */
export async function pictureBytes(path: string, what: string): Promise<Buffer> {
	const bytes = await readFile(path).catch(() => undefined);
	if (bytes?.length) return bytes;
	throw new Error(`no picture pair: the ${what} ${basename(path)} cannot be read`);
}

/**
 * The design crop and the built picture of a part, as a reviewer is shown them: the report's
 * own, or a bundle's, and a layout's slot covered alike in both. A report the tester left
 * without a pair says why it took none.
 */
export async function picturePair(
	report: PartReport,
	given: EyePorts['pictures']
): Promise<EyePair> {
	const own = report.picture && { design: report.picture.crop, built: report.picture.built };
	const from = given ?? own;
	if (!from) throw new Error(`no picture pair: ${unpicturedWhy(report)}`);
	const design = await pictureBytes(from.design, 'design crop');
	const built = await pictureBytes(from.built, 'built picture');
	return coverSlot(report, { design, built, rows: report.failures });
}
