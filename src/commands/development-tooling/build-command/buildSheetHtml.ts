// @harness-uid u_kw7hf3onif
import type { SheetBand, SheetPicture, SheetVerdict } from './buildSheet.types';

/** The sheet's width and the width of each of its two picture columns, in CSS pixels. */
export const sheetWidth = 1920;
const column = 924;
const shownLines = 2;
const kinds = ['component', 'section', 'page'];

const marks: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const escape = (text: string) => text.replace(/[&<>"]/g, (mark) => marks[mark]);
const clip = (line: string) => (line.length > 260 ? line.slice(0, 257) + '...' : line);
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

/**
 * Pure: what the sheet shows of a tester verdict file. Fields it does not know are ignored and
 * missing ones tolerated: the tester may say more, or less, than when this was written.
 */
export function sheetVerdict(report: unknown): SheetVerdict {
	const file = (report && typeof report === 'object' ? report : {}) as Record<string, unknown>;
	const verdict = file.verdict === 'pass' || file.verdict === 'fail' ? file.verdict : undefined;
	const kind = text(file.kind);
	const unjudged = list(file.notes).filter(
		(note): note is string => typeof note === 'string' && /look not judged/i.test(note)
	);
	return {
		...(verdict ? { verdict } : {}),
		...(kind ? { kind } : {}),
		lines: [...list(file.failures).map(failureLine), ...unjudged],
		unjudged: unjudged.length > 0,
		screenshots: list(file.screenshots).filter((path) => typeof path === 'string')
	};
}

const area = (band: SheetBand) =>
	band.design ? band.design.width * band.design.height : Number.MAX_SAFE_INTEGER;
/** A kind the sheet does not know is read last. */
const rank = (band: SheetBand) => (kinds.indexOf(band.kind) + 1 || kinds.length + 1) - 1;

/**
 * Pure: bottom-up reading order. Components, then sections, then the page; inside each the
 * smallest design crop first, and a part without a crop after those that have one.
 */
export function orderBands(bands: SheetBand[]): SheetBand[] {
	return bands
		.map((band, at) => ({ band, at }))
		.sort(
			(one, other) =>
				rank(one.band) - rank(other.band) || area(one.band) - area(other.band) || one.at - other.at
		)
		.map(({ band }) => band);
}

/** Pure: one scale for both pictures of a band: real size, smaller only to fit the column. */
export function sheetScale(band: Pick<SheetBand, 'design' | 'built'>): number {
	return Math.min(1, column / Math.max(band.design?.width ?? 1, band.built?.width ?? 1, 1));
}

function figure(label: string, picture: SheetPicture | undefined, scale: number) {
	const size = (length: number) => Math.max(1, Math.round(length * scale));
	const shown = picture
		? `<img src="${picture.src}" width="${size(picture.width)}" height="${size(picture.height)}" alt="">`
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

function failures(lines: string[]) {
	if (!lines.length) return '';
	const more = lines.length > shownLines ? [`and ${lines.length - shownLines} more`] : [];
	const shown = [...lines.slice(0, shownLines).map(clip), ...more];
	return `<ul class="lines">${shown.map((line) => `<li>${escape(line)}</li>`).join('')}</ul>`;
}

function bandHtml(band: SheetBand) {
	const scale = sheetScale(band);
	const head = `<h2>${escape(band.name)}</h2><span class="kind">${escape(band.kind)}</span>${chips(band)}<span class="sizes">${sizes(band, scale)}</span>`;
	const pair = figure('design', band.design, scale) + figure('built', band.built, scale);
	return `<section class="band"><header>${head}</header>${failures(band.lines)}<div class="pair">${pair}</div></section>`;
}

function summary(bands: SheetBand[]) {
	const count = (verdict?: string) => bands.filter((band) => band.verdict === verdict).length;
	const unjudged = bands.filter((band) => band.unjudged).length;
	const said = [
		`${bands.length} part${bands.length === 1 ? '' : 's'}`,
		`${count('pass')} pass`,
		`${count('fail')} fail`,
		`${count()} not tested`,
		...(unjudged ? [`look not judged on ${unjudged}`] : [])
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
