// @harness-uid u_kw7hf3onif
import { sheetPicture } from './buildSheet';
import { sheetHtml } from './buildSheetHtml';
import { eyeReviewLine } from './part-tester/partEyeLines';
import type { SheetBand } from './buildSheet.types';
import type { RejudgeRow } from './eyeRejudge.types';

/** One flipped part as a band of the build sheet: its pictures, the reason and its tier-1 rows. */
async function flipBand(row: RejudgeRow): Promise<SheetBand> {
	const [design, built] = await Promise.all([sheetPicture(row.design), sheetPicture(row.built)]);
	const why = row.review ? eyeReviewLine(row.review) : row.reason;
	const lines = [why, `tolerated tier-1 rows: ${row.kinds} (${row.name})`];
	const band: SheetBand = {
		name: row.part,
		kind: row.kind,
		verdict: 'pass',
		unjudged: false,
		lines
	};
	return { ...band, ...(design ? { design } : {}), ...(built ? { built } : {}) };
}

/**
 * The flip sheet of a re-judge, as one HTML page drawn by the build's own design | built sheet:
 * a band for every part whose fail flips to a pass, its design crop beside its built picture
 * at the same scale, under the reviewer's reason. Parts that stay failed are left out.
 */
export async function flipSheet(rows: RejudgeRow[]): Promise<string> {
	const flips = rows.filter((row) => row.outcome === 'too-strict');
	return sheetHtml('Eye review flips, FAIL to PASS', await Promise.all(flips.map(flipBand)));
}
