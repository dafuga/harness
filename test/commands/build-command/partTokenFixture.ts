const size = '<meta name="artboard-size" content="800x600" />';

/**
 * Build #1's Schedule button as its approved artboard draws it, on the artboard's own token
 * values: a light yellow fill, a line and brown ink, in a card (e1) under a heading (e2).
 */
const chipBoard = (line: string) => `<!doctype html><html><head>${size}
<style data-design-tokens>:root { --hx-color-primary-soft: #f6e7b4; --hx-color-primary-line: ${line};
--hx-color-primary-ink: #6b4a00; --hx-color-text: #0d1a26; }</style>
<style>body { margin: 0; font: 14px/20px sans-serif; color: var(--hx-color-text); }
.chip { display: inline-block; padding: 6px 14px; border: 1px solid var(--hx-color-primary-line);
border-radius: 8px; background: var(--hx-color-primary-soft); color: var(--hx-color-primary-ink); }
</style></head><body><section><h3>Scheduled tasks</h3><span class="chip" role="button">Schedule</span>
</section></body></html>`;

/** The sheet the shared look fixture plans: a card, and the chip cropped at its own element. */
const sheet = (board: string) => ({
	...{ desktop: board, phone: board },
	visual: [
		{ name: 'HubListDetailPage', elementIds: [] },
		{ name: 'Chip card', elementIds: ['e1'] },
		{ name: 'Schedule chip', elementIds: ['e3'] }
	],
	...{ main: ['Chip card'], shared: [['Schedule chip', 'Chip card']] as string[][] }
});

/** The button with the gold line build #1 drew. */
export const chipArtboard = chipBoard('#e2c262');
export const chipSheet = sheet(chipArtboard);

/**
 * A line colour no theme token is near: the nearest of the app's 82 light tokens is 94 away
 * (CIE76) and a token is told to the worker within 16. The app's theme has held the gold line
 * itself since 23f2587f5f (--hx-color-primary-line-strong), so gold is refused no more.
 */
const line = '#c800ff';
export const stranger = { line, sheet: sheet(chipBoard(line)) };

const text = '--hx-color-text: #0d1a26;';

/**
 * A light theme that has the design's three values. Two more tokens hold the same values under
 * a name of another role: a fill is not written with a line token, nor a line with a surface.
 */
export const themeWithTokens = `${text} --hx-color-ask-line: #f6e7b4; --hx-color-primary-soft: #f6e7b4;
--hx-color-gold-surface: #e2c262; --hx-color-primary-line: #e2c262; --hx-color-primary-ink: #6b4a00;`;

/** The app's light theme of build #1: the same names on other values, and no ink at all. */
export const themeWithout = `${text} --hx-color-primary: #755200; --hx-color-primary-soft: #eeeae0;
--hx-color-primary-line: #c1b18c; --hx-color-primary-ink: #755200;`;

/**
 * Build 7s87393pep's brand mark: one svg of text-coloured pillars around a yellow centre square,
 * on the artboard's own primary value. A dot in a colour no token holds is the asset's own, and
 * the black an open line fills nothing with is no colour at all.
 */
const square = (x: number, y: number, kind: string) =>
	`<rect class="${kind}" x="${x}" y="${y}" width="18" height="18" rx="3"/>`;
const pillars = [0, 46].flatMap((x) => [0, 23, 46].map((y) => square(x, y, 'pillar'))).join('');
const brandBoard = `<!doctype html><html><head>${size}
<style data-design-tokens>:root { --hx-color-text: #0d1a26; --hx-color-primary: #f3c33b; }</style>
<style>body { margin: 0; } .brand { display: block; width: 72px; height: 72px; }
.pillar { fill: var(--hx-color-text); } .bar { fill: var(--hx-color-primary); }</style></head>
<body><section><svg class="brand" role="img" aria-label="Harness" viewBox="0 0 64 64">${pillars}
${square(23, 23, 'bar')}<rect x="29" y="2" width="6" height="6" fill="#c800ff"/>
<path d="M23 60h18" stroke="var(--hx-color-text)"/></svg></section></body></html>`;

export const brandSheet = {
	...{ desktop: brandBoard, phone: brandBoard },
	visual: [
		{ name: 'HubListDetailPage', elementIds: [] },
		{ name: 'Brand card', elementIds: ['e1'] },
		{ name: 'Brand mark', elementIds: ['e2'] }
	],
	...{ main: ['Brand card'], shared: [['Brand mark', 'Brand card']] as string[][] }
};

/** The app's light theme of that build: the board's primary value lives under the fill name. */
export const brandTheme = `${text} --hx-color-primary: #755200; --hx-color-primary-fill: #f3c33b;`;
