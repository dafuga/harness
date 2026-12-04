/*
 * The brand mark of the Members page sidebar (item 4gb3aq, run yksjqL, row e3), cut down to the
 * mark. The approved design draws it as an 18px span with a yellow CSS background; the shared
 * Sidebar draws the same square as an svg rect filled with the theme's primary colour. A person
 * sees one mark, and the paint row failed because a fill was read from CSS backgrounds only.
 */

/** The colours of these marks as a person sees them on white. */
export const painted = {
	...{ gold: 'rgb(243,195,59)', blue: 'rgb(42,111,219)' },
	// The gold at half fill-opacity on white.
	faint: 'rgb(249,225,157)'
};

/** The paint row the contract stage fixed for the mark: its hue, and the colour itself. */
export const markPaint = {
	...{ id: 'e3', hue: 44, colour: painted.gold },
	box: { x: 26, y: 24, width: 18, height: 18 }
};

const theme = '<style>:root{--hx-color-primary-fill:#f3c33b}.logo{width:18px;height:18px}</style>';
const svg = (shape: string, more = '') =>
	`${theme}<svg class="logo" viewBox="0 0 14 14" ${more}>${shape}</svg>`;
const square = (attributes = '') => `<rect width="14" height="14" rx="4" ${attributes}/>`;

/** The mark as the design draws it: a span with a CSS background. */
export const markAsSpan =
	'<span style="display:inline-block;width:18px;height:18px;border-radius:5px;background:#f3c33b"></span>';

/** The mark as the shared Sidebar draws it: an svg rect, its fill a theme token set on the svg. */
export const markAsRect = svg(square(), 'style="fill:var(--hx-color-primary-fill)"');

/** The same square filled with the text colour where it stands. */
export const markInTextColour = `<span style="color:#f3c33b">${svg(square('fill="currentColor"'))}</span>`;

/** The square in another colour, and in the gold at half fill-opacity: neither is the gold. */
export const markBlue = svg(square('fill="#2a6fdb"'));
export const markFaint = svg(square('fill="#f3c33b" fill-opacity="0.5"'));

const gradient =
	'<defs><linearGradient id="g"><stop offset="0" stop-color="#f3c33b"/><stop offset="1" stop-color="#f3c33b"/></linearGradient></defs>';

/** Shapes that fill nothing a person sees in the gold, by name. */
export const unfilled: Record<string, string> = {
	'a stroke-only shape': svg(square('fill="none" stroke="#f3c33b" stroke-width="2"')),
	'a shape that is not displayed': svg(square('fill="#f3c33b" style="display:none"')),
	'a shape that is not visible': svg(square('fill="#f3c33b" style="visibility:hidden"')),
	'a shape in an svg that is fully see-through': svg(square('fill="#f3c33b"'), 'opacity="0"'),
	'a shape of no size': svg('<rect width="0" height="14" fill="#f3c33b"/>'),
	'a shape under 16 square pixels': svg('<rect width="2.5" height="2.5" fill="#f3c33b"/>'),
	'a see-through fill': svg(square('fill="#f3c33b" fill-opacity="0"')),
	'a gradient': svg(`${gradient}${square('fill="url(#g)"')}`),
	// Open lines keep the default black fill and fill no area: three strokes of a list icon.
	'lines that enclose no area': svg('<path d="M3 4h10M3 8h10M3 12h6" stroke="#f3c33b"/>')
};
