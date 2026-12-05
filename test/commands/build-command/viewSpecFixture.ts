/*
 * Two parts of the approved HubViewSpecDialog design (plan run aU7CFZ), cut down to what their
 * built parts drew wrong. The Rules table (crop shared-4, candidate 3a0e366e79) separates its
 * cells with a "|" character in a faint colour, heads them with a filled row and rules each
 * later row with a line above it; the contract held the words alone, and the part was built
 * with "/" in the text colour. The Decision question card (crop shared-1, candidate 5f1372c02f)
 * draws each answer as a white box, the recommended one with a yellow border and the last one
 * dashed; the contract held "one box around the rows", and the part was built with one grey
 * border for all and no fill behind the dashed answer.
 */
export const viewSpecWords = {
	head: ['Case', 'Retry'],
	rule: ['Answered', 'None'],
	first: ['Approve', 'Starts the build'],
	other: ['Other', 'Write your own']
};
const { head, rule, first, other } = viewSpecWords;

const tableRow = (cells: string[], mark: string) =>
	`<div class="row"><span>${cells[0]}</span> <span class="sep">${mark}</span> <span>${cells[1]}</span></div>`;
const answer = (name: string, [label, detail]: string[]) =>
	`<button class="${name}"><b>${label}</b><span class="d">${detail}</span></button>`;
const markup = (mark: string) =>
	`<div class="card"><div class="tbl">${tableRow(head, mark)}${tableRow(rule, mark)}</div>` +
	`${answer('opt first', first)}${answer('opt dash', other)}</div>`;

const shared = `.card { width: 300px; padding: 10px; background: #fcf2d4; border: 1px solid #cdc6a2; border-radius: 10px; }
.tbl { margin: 0 0 10px; background: #fafcfe; border: 1px solid #cfd6e0; border-radius: 8px; overflow: hidden; }
.row { display: grid; grid-template-columns: 1fr auto 1fr; gap: 8px; padding: 9px 12px; }
.opt { display: block; box-sizing: border-box; width: 100%; margin: 0 0 9px; padding: 12px 14px; font: inherit; color: inherit; text-align: left; border-radius: 8px; }
.opt b, .opt .d { display: block; }
.d { color: #56606a; font-size: 12px; }`;

/** The design: e1 card, e2 table, e3 and e7 its rows (e5 and e9 the marks), e11 and e14 the answers. */
const designCss = `${shared}
.row { border-top: 1px solid #cfd6e0; }
.row:first-child { border-top: 0; background: #f2eedf; font-weight: 700; }
.sep { color: #c9c4ac; }
.opt { background: #fafcfe; border: 1px solid #cfd6e0; }
.opt.first { border-color: #d6c48a; }
.opt.dash { border-style: dashed; }`;

/** What the two rejected candidates drew: one border for every answer, nothing behind the dashed one, no line above the second row. */
const wrongCss = `${shared}
.row:first-child { background: #f2eedf; font-weight: 700; }
.opt { background: #fafcfe; border: 1px solid #cfd6e0; }
.opt.dash { background: transparent; border-style: dashed; }`;

const page = (css: string, body: string) =>
	`<!doctype html><html><head><meta name="artboard-size" content="800x600" /><style>` +
	`body { margin: 0; font: 13px/1.5 sans-serif; color: #1a2330; background: #f2f5fa; } ${css}` +
	`</style></head><body>${body}</body></html>`;

export const viewSpecArtboard = page(designCss, markup('|'));

const built = (css: string, mark: string) =>
	`<style>.card { font: 13px/1.5 sans-serif; color: #1a2330; } ${css}</style>${markup(mark)}`;

export const viewSpecBuilt = {
	right: built(designCss, '|'),
	/** The separators as the candidate drew them: another character, in the colour of the text. */
	wrong: built(wrongCss, '/'),
	/** The right character in the colour of the text. */
	dark: built(designCss.replace('.sep { color: #c9c4ac; }', ''), '|')
};

export const viewSpecColours = {
	mark: 'rgb(201,196,172)',
	white: 'rgb(250,252,254)',
	line: 'rgb(207,214,224)',
	ask: 'rgb(214,196,138)',
	head: 'rgb(242,238,223)',
	card: 'rgb(252,242,212)'
};
