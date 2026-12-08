// @harness-uid u_kw7hf3onif
import { flagOutlines, flagWords, sheetFlags } from './buildSheetFlags';
import type { SheetBand, SheetPicture, SheetVerdict } from './buildSheet.types';
import type { RowFailure } from './part-tester/partTester.types';

/** The sheet's width and the width of each of its two picture columns, in CSS pixels. */
export const sheetWidth = 1920;
const column = 924;
const shownLines = 3;
/** What a person compares first: the picture proof, then the look read from the artboard. */
const firstChecks = ['picture', 'look'];
const kinds = ['layout', 'component', 'section', 'page'];

const marks: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const escape = (text: string) => text.replace(/[&<>"]/g, (mark) => marks[mark]);
/** Two lines of the sheet hold about this many letters: a measured value is not cut before that. */
const clip = (line: string) => (line.length > 420 ? line.slice(0, 417) + '...' : line);
const text = (value: unknown) => (typeof value === 'string' && value ? value : undefined);
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

/** One failed check in a line; a failure of a shape the sheet does not know is shown as it is. */
function failureLine(failure: unknown): string {
	if (typeof failure === 'string') return failure;
	if (!failure || typeof failure !== 'object') return String(failure);
	const row = failure as Record<string, unknown>;
	const where = [row.row, row.check, row.viewport].map(text).filter(Boolean).join(' ');
	const expected = text(row.expected);
	const seen = text(row.seen);
	const said = [expected && `expected ${expected}`, seen && `seen ${seen}`].filter(Boolean);
	const what = said.length ? said.join('; ') : (text(row.message) ?? JSON.stringify(failure));
	return where ? `[${where}] ${what}` : what;
}

const fields = (value: unknown) =>
	(value && typeof value === 'object' ? value : {}) as Record<string, unknown>;

/** Failures in reading order: picture, look, a look that was not judged, then every other check. */
function failureLines(failures: unknown[], unjudged: string[]): string[] {
	const place = (failure: unknown) => {
		const at = firstChecks.indexOf(text(fields(failure).check) ?? '');
		return at < 0 ? firstChecks.length + 1 : at;
	};
	return [
		...failures.map((failure) => ({ at: place(failure), line: failureLine(failure) })),
		...unjudged.map((line) => ({ at: firstChecks.length, line }))
	]
		.sort((one, other) => one.at - other.at)
		.map(({ line }) => line);
}

/** Typed failure-line formatter for structured tester failures and unjudged-look notes. */
export const rowFailureLines = (failures: RowFailure[], unjudged: string[]): string[] =>
	failureLines(failures, unjudged);

/**
 * Pure: what the sheet shows of a tester verdict file. Fields it does not know are ignored and
 * missing ones tolerated: the tester may say more, or less, than when this was written.
 */
export function sheetVerdict(report: unknown): SheetVerdict {
	const file = fields(report);
	const verdict = file.verdict === 'pass' || file.verdict === 'fail' ? file.verdict : undefined;
	const kind = text(file.kind);
	const screenshots = list(file.screenshots).filter((path) => typeof path === 'string');
	// A layout with a slot is shown whole, with its dashed placeholder: not its own region alone.
	const whole = fields(file.shell).name
		? screenshots.find((path) => /\.example-/.test(path))
		: undefined;
	const built = whole ?? text(fields(file.picture).built);
	const flags = whole ? [] : sheetFlags(report);
	const unjudged = list(file.notes).filter(
		(note): note is string => typeof note === 'string' && /look not judged/i.test(note)
	);
	return {
		...(verdict ? { verdict } : {}),
		...(kind ? { kind } : {}),
		lines: failureLines(list(file.failures), unjudged),
		unjudged: unjudged.length > 0,
		screenshots,
		...(built ? { built } : {}),
		...(flags.length ? { flags } : {})
	};
}

const area = (band: SheetBand) =>
	band.design ? band.design.width * band.design.height : Number.MAX_SAFE_INTEGER;
/** A kind the sheet does not know is read last. */
const rank = (band: SheetBand) => (kinds.indexOf(band.kind) + 1 || kinds.length + 1) - 1;

const byArea = (one: SheetBand, other: SheetBand) =>
	one.kind === 'page' && other.kind === 'page' ? 0 : area(one) - area(other);

/**
 * Pure: bottom-up reading order. Components, then sections, then the page; inside each the
 * smallest design crop first (except page viewport/theme bands, which keep their reading order),
 * and a part without a crop after those that have one.
 */
export function orderBands(bands: SheetBand[]): SheetBand[] {
	return bands
		.map((band, at) => ({ band, at }))
		.sort(
			(one, other) =>
				rank(one.band) - rank(other.band) || byArea(one.band, other.band) || one.at - other.at
		)
		.map(({ band }) => band);
}

/** Pure: one scale for both pictures of a band: real size, smaller only to fit the column. */
export function sheetScale(band: Pick<SheetBand, 'design' | 'built'>): number {
	return Math.min(1, column / Math.max(band.design?.width ?? 1, band.built?.width ?? 1, 1));
}

function figure(label: string, picture: SheetPicture | undefined, scale: number, marks = '') {
	const size = (length: number) => Math.max(1, Math.round(length * scale));
	const shown = picture
		? `<div class="shot"><img src="${picture.src}" width="${size(picture.width)}" height="${size(picture.height)}" alt="">${marks}</div>`
		: `<p class="none">no ${label === 'design' ? 'design crop' : 'built picture'}</p>`;
	return `<figure><figcaption>${label}</figcaption>${shown}</figure>`;
}

/** The tester's own word in its colour; no verdict is an absence, said in muted text. */
function chips(band: SheetBand) {
	const said = band.verdict
		? `<span class="chip ${band.verdict}">${band.verdict.toUpperCase()}</span>`
		: '<span class="chip none">NOT TESTED</span>';
	return said + (band.unjudged ? '<span class="chip fail">LOOK NOT JUDGED</span>' : '');
}

function sizes(band: SheetBand, scale: number) {
	const size = (picture?: SheetPicture) =>
		picture ? `${picture.width}×${picture.height}` : 'none';
	const shown = scale < 1 ? ` · both shown at ${Math.round(scale * 100)}%` : '';
	return `design ${size(band.design)} · built ${size(band.built)}${shown}`;
}

function failures(lines: string[], most = shownLines) {
	if (!lines.length) return '';
	const more = lines.length > most ? [`and ${lines.length - most} more`] : [];
	const shown = [...lines.slice(0, most).map(clip), ...more];
	return `<ul class="lines">${shown.map((line) => `<li>${escape(line)}</li>`).join('')}</ul>`;
}

function bandHtml(band: SheetBand) {
	const scale = sheetScale(band);
	const wrote = band.coders ? `<span class="sizes">written by ${escape(band.coders)}</span>` : '';
	const head = `<h2>${escape(band.name)}</h2><span class="kind">${escape(band.kind)}</span>${chips(band)}<span class="sizes">${sizes(band, scale)}</span>${wrote}`;
	const marks = flagOutlines(band.flags ?? [], scale);
	// A kept verdict's picture says its round; the line of the rounds takes no failing row's place.
	const built = band.kept ? `built in round ${band.kept}, the last judged round` : 'built';
	const pair = figure('design', band.design, scale) + figure(built, band.built, scale, marks);
	const flagged = failures([flagWords(band.flags ?? [])].filter(Boolean));
	const lines = failures(band.lines, shownLines + (band.kept ? 1 : 0));
	return `<section class="band"><header>${head}</header>${lines}${flagged}<div class="pair">${pair}</div></section>`;
}

function summary(bands: SheetBand[]) {
	const count = (verdict?: string) => bands.filter((band) => band.verdict === verdict).length;
	// A verdict that fails an unjudged look is counted there; an older one passed it with a note.
	const unjudged = bands.filter((band) => band.unjudged && band.verdict === 'pass').length;
	const said = [
		`${bands.length} part${bands.length === 1 ? '' : 's'}`,
		`${count('pass')} pass`,
		`${count('fail')} fail`,
		`${count()} not tested`,
		...(unjudged ? [`${unjudged} passed with look not judged`] : [])
	];
	return said.join(' · ');
}

const style = `*{box-sizing:border-box}html,body{margin:0}
body{width:${sheetWidth}px;background:#ffffff;color:#16202b;font:16px/1.4 system-ui,-apple-system,'Segoe UI','DejaVu Sans',sans-serif}
.top{padding:20px 24px 14px;border-bottom:2px solid #c9d0d9}
h1{margin:0;font-size:26px}
.sum{margin:4px 0 0;color:#5a6674}
.band{padding:16px 24px 22px;border-bottom:2px solid #e3e6ea}
header{display:flex;flex-wrap:wrap;align-items:center;gap:6px 14px}
h2{margin:0;font-size:22px;overflow-wrap:anywhere}
.kind,.sizes,figcaption,.none{color:#5a6674;font-size:15px}
.chip{padding:2px 10px;border:1px solid #c9d0d9;border-radius:999px;font-size:14px;font-weight:700;letter-spacing:.04em}
.pass{color:#0c6645;background:#e2f4ea;border-color:#9fd3b8}
.fail{color:#a1181f;background:#fbe4e5;border-color:#e8a0a3}
.lines{margin:8px 0 0;padding-left:22px;color:#a1181f;font-size:15px;overflow-wrap:anywhere}
.pair{display:grid;grid-template-columns:${column}px ${column}px;gap:24px;margin-top:12px;align-items:start}
figure{margin:0;min-width:0}
figcaption{margin-bottom:6px}
img{display:block;outline:1px solid #c9d0d9}
.shot{position:relative;width:max-content}.flag{position:absolute;box-sizing:border-box;border:2px solid #c62828}
p.none{margin:0}`;

/**
 * Pure: one light page for a whole build: a band a part, its design crop on the left and the
 * built part on the right at the same scale, under the tester's verdict and first failures.
 */
export function sheetHtml(title: string, bands: SheetBand[]): string {
	const top = `<div class="top"><h1>${escape(title)}: design | built</h1><p class="sum">${summary(bands)}</p></div>`;
	const body = orderBands(bands).map(bandHtml).join('\n');
	return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escape(title)}</title><style>${style}</style></head><body>${top}\n${body}</body></html>`;
}
