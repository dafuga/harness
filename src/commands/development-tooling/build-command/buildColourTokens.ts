// @harness-uid u_kw7hf3onif
import { applyColourFacts } from './buildColourFacts';
import type { BuildRows, PartRows } from './buildPartRows.types';
import type { Rgb } from './part-tester/partPicture.types';
import type { ColourToken, ColourUse, StyleFacts } from './part-tester/partStyle.types';
import { borderSides } from './part-tester/partStyleWords';
import { rgbGap } from './part-tester/pictureColour';

/** What a token's name says it paints: a fill, a line, or text. */
type ColourRole = 'background' | 'border' | 'text';
/** An icon and a placeholder are drawn in a colour of text; a ring is a line around a box. */
const drawnAs: Partial<Record<ColourUse, ColourRole>> = {
	...{ icon: 'text', placeholder: 'text', ring: 'border' }
};
const roleOf = (use: ColourUse): ColourRole => drawnAs[use] ?? (use as ColourRole);
/** One colour a style draws: its use, its value, and for a see-through ring its share in percent. */
type Drawn = [use: ColourUse, colour: string, share?: number];

/** The words in a token's name that say what it paints: a fill, a line, or text. */
const roles: Record<ColourRole, RegExp> = {
	background: /background|surface|soft|tint|fill|chip|selected|option/,
	border: /border|line/,
	text: /text|ink|contrast/
};
const uses = Object.keys(roles) as ColourRole[];
const channels = (colour: string) => (colour.match(/\d+/g) ?? []).map(Number);
const rgb = (colour: string) => channels(colour) as Rgb;
const fallbackRoles: [ColourRole, RegExp][] = [
	['text', /(?:^|-)(?:text|ink|contrast|head|on)(?:-|$)/],
	['border', /(?:^|-)(?:border|line|secondary)(?:-|$)/],
	[
		'background',
		/(?:^|-)(?:background|surface|soft|tint|fill|chip|selected|option|added|removed|wash|control|ask|hover|badge)(?:-|$)/
	]
];

/** Read compound token names from their most specific purpose, e.g. surface-card-line. */
function matchesRole(name: string, use: ColourRole): boolean {
	// The base success colour also fills status dots and progress bars.
	if (name === '--hx-color-success') return use === 'background' || use === 'text';
	// "head" alone in a fill's name (surface-head) is the head of a table or a card, not its text.
	const headFill =
		!/(?:^|-)(?:text|ink|contrast|on)(?:-|$)/.test(name) && roles.background.test(name);
	if (headFill && /(?:^|-)head(?:-|$)/.test(name)) return use === 'background';
	return fallbackRoles.find(([, words]) => words.test(name))?.[0] === use;
}

/** CIE76 distance, kept below the pixel matcher's own colour reach. */
const roleDistance = 16;

/** Pure: a colour as the worker reads it in a style sheet: `#rrggbb`. */
export const hex = (colour: string) =>
	'#' +
	channels(colour)
		.map((part) => part.toString(16).padStart(2, '0'))
		.join('');

/** How well a token's name fits a use: its own role counts, another role's word counts against. */
const fit = (name: string, use: ColourRole) =>
	(roles[use].test(name) ? 2 : 0) -
	Number(uses.some((other) => other !== use && roles[other].test(name)));

/** Among tokens of one value: the name whose role fits the use, an --hx- name, the shortest. */
function pick(names: string[], use: ColourRole): string | undefined {
	const order = (name: string) => [-fit(name, use), Number(!name.startsWith('--hx-')), name.length];
	return [...names].sort((one, other) => {
		const [a, b] = [order(one), order(other)];
		const at = a.findIndex((rank, index) => rank !== b[index]);
		return at < 0 ? one.localeCompare(other) : a[at] - b[at];
	})[0];
}

/** Every colour a style draws, with what it is used for. */
function drawn(style: StyleFacts = {}): Drawn[] {
	const edges = Object.values(borderSides(style.border)).map((edge) => edge.colour);
	const { placeholder, ring } = style;
	return [
		...(style.background ? [['background', style.background] as Drawn] : []),
		...edges.map((colour): Drawn => ['border', colour]),
		...(style.colour ? [['text', style.colour] as Drawn] : []),
		...(placeholder ? [['placeholder', placeholder] as Drawn] : []),
		// A see-through ring is named by the solid colour it is mixed from, as the design writes it.
		...(ring
			? [['ring', ring.solid ?? ring.colour, ...(ring.solid ? [ring.share] : [])] as Drawn]
			: [])
	];
}

const valued = (map: Record<string, string>, colour: string) =>
	Object.keys(map).filter((name) => map[name] === colour);

/** Exact matches retain priority; approximation is reserved for nearby shared tokens of the same role. */
function named(
	[use, colour, share]: Drawn,
	theme: Record<string, string>,
	design: Record<string, string>,
	other: Record<string, string> = {}
): ColourToken {
	const names = Object.keys(theme);
	const role = roleOf(use);
	const mixed = share ? { share } : {};
	const exact = pick(valued(theme, colour), role);
	if (exact) return { use, colour, token: exact, ...mixed };

	const board = rgb(colour);
	const byGap = names
		.map((name) => ({ name, distance: rgbGap(rgb(theme[name]), board) }))
		.sort((a, b) => a.distance - b.distance);
	const nearest = (list: typeof byGap) =>
		list.filter((entry) => entry.distance === list[0]?.distance).map(({ name }) => name);
	const close = byGap.filter(
		({ name, distance }) =>
			name.startsWith('--hx-color-') && matchesRole(name, role) && distance <= roleDistance
	);
	const token = pick(nearest(close), role);
	if (token) return { use, colour, token, replacement: theme[token], ...mixed };
	const own = pick(valued(design, colour), role);
	// The artboard drew an app token in its dark value (va7nyj: --hx-color-error #f2545b).
	if (own && theme[own] && other[own] === colour)
		return { use, colour, token: own, replacement: theme[own], ...mixed };
	const near = pick(nearest(byGap), role);
	return {
		...{ use, colour },
		...(own ? { design: own } : {}),
		...(near ? { nearest: { token: near, colour: theme[near] } } : {})
	};
}

/** The colour each icon of a part is drawn in, and the colours of the tile painted around it. */
const iconColours = (part: PartRows): Drawn[] =>
	(part.icons ?? []).flatMap((icon) => [
		...(icon.colour ? [['icon', icon.colour] as Drawn] : []),
		...drawn(icon.tile)
	]);

/**
 * Pure: every colour one part draws, once for each use: its own box, its rows, its painted
 * fills, its icons and their tiles, the boxes and bands around its rows, and its marks.
 */
export function partColours(
	part: PartRows,
	theme: Record<string, string>,
	design: Record<string, string> = {},
	other: Record<string, string> = {}
): ColourToken[] {
	const all = [
		...drawn(part.style),
		...part.rows.flatMap((row) => drawn(row.look?.style)),
		...(part.paints ?? []).flatMap((paint) => drawn({ background: paint.colour })),
		...iconColours(part),
		// The boxes around and behind its rows, and the characters it draws as text.
		...[...(part.surfaces ?? []), ...(part.bands ?? [])].flatMap((box) => drawn(box.style)),
		...(part.marks ?? []).flatMap((mark) => drawn(mark.style))
	];
	const once = new Map(all.map((entry) => [entry.join(' '), entry]));
	return [...once.values()].map((entry) => named(entry, theme, design, other));
}

/** Remap a board paint token when the app light theme holds that shade under another name (e.g. -fill). */
function remapPaint(
	paint: string[] | undefined,
	background: string | undefined,
	theme: Record<string, string>,
	design: Record<string, string>
): string[] | undefined {
	if (!paint?.length) return paint;
	return paint.map((name) => {
		const drawn = design[name] ?? background;
		if (!drawn || theme[name] === drawn) return name;
		return named(['background', drawn], theme, design).token ?? name;
	});
}

/**
 * Pure: every part with the theme token of each colour it draws, so the worker writes tokens of
 * the design's own values: a hue word never stands for a token. Row paint tokens whose artboard
 * shade moved to a different app token (such as -fill) are remapped to the app's token name.
 */
export function withColourTokens<Rows extends BuildRows>(
	rows: Rows,
	theme: Record<string, string>,
	design: Record<string, string> = {},
	other: Record<string, string> = {}
): Rows {
	const parts = rows.parts.map((part) => {
		const colours = partColours(part, theme, design, other);
		const mapped = part.rows.map((row) => {
			const paint = remapPaint(row.look?.paint, row.look?.style?.background, theme, design);
			return paint && row.look ? { ...row, look: { ...row.look, paint } } : row;
		});
		return applyColourFacts({ ...part, rows: mapped }, colours);
	});
	return { ...rows, parts };
}

/**
 * Pure: why no part of a build may start: the colours the design draws that no theme token has,
 * each with the token the design draws it with and the nearest theme token. A worker may not
 * write a literal colour, so such a part can never match its design. Nothing when all are named.
 */
export function missingTokenBlock(
	rows: Pick<BuildRows, 'parts'>,
	page: string
): string | undefined {
	const missing = new Map<string, string>();
	for (const { use, colour, token, design, nearest } of rows.parts.flatMap(
		(part) => part.colours ?? []
	)) {
		if (token) continue;
		const own = design ? `the design draws it with ${design}` : 'the design draws it with no token';
		const near = nearest
			? `the nearest theme token is ${nearest.token} = ${hex(nearest.colour)}`
			: 'the theme has no colour token';
		missing.set(`${use} ${colour}`, `${use} ${hex(colour)} (${own}; ${near})`);
	}
	if (!missing.size) return undefined;
	const count = `${missing.size} colour${missing.size === 1 ? '' : 's'}`;
	return `The design of ${page} draws ${count} no token of the app's light theme has: ${[...missing.values()].join(', ')}. A worker may not write a literal colour, so no part can match them and no part work was started. Give theme tokens these values, or draw the design in theme values, then build again. A colour the approved design draws gets a named token, never the nearest one: send each hex with its part and use to the colours list owner (harness info build-rules, Colours).`;
}
