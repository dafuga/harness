// @harness-uid u_kw7hf3onif
import type { BuildRows, PartRows } from './buildPartRows.types';
import type { ColourToken, ColourUse, StyleFacts } from './part-tester/partStyle.types';
import { sameColour } from './part-tester/partStyleChecks';
import { borderSides } from './part-tester/partStyleWords';

/** The words in a token's name that say what it paints: a fill, a line, or text. */
const roles: Record<ColourUse, RegExp> = {
	background: /background|surface|soft|tint|fill|chip|selected|option/,
	border: /border|line/,
	text: /text|ink|contrast/
};
const uses = Object.keys(roles) as ColourUse[];
const channels = (colour: string) => (colour.match(/\d+/g) ?? []).map(Number);
const gap = (one: string, other: string) =>
	channels(one).reduce((sum, part, at) => sum + Math.abs(part - channels(other)[at]), 0);

/** Pure: a colour as the worker reads it in a style sheet: `#rrggbb`. */
export const hex = (colour: string) =>
	'#' +
	channels(colour)
		.map((part) => part.toString(16).padStart(2, '0'))
		.join('');

/** How well a token's name fits a use: its own role counts, another role's word counts against. */
const fit = (name: string, use: ColourUse) =>
	(roles[use].test(name) ? 2 : 0) -
	Number(uses.some((other) => other !== use && roles[other].test(name)));

/** Among tokens of one value: the name whose role fits the use, an --hx- name, the shortest. */
function pick(names: string[], use: ColourUse): string | undefined {
	const order = (name: string) => [-fit(name, use), Number(!name.startsWith('--hx-')), name.length];
	return [...names].sort((one, other) => {
		const [a, b] = [order(one), order(other)];
		const at = a.findIndex((rank, index) => rank !== b[index]);
		return at < 0 ? one.localeCompare(other) : a[at] - b[at];
	})[0];
}

/** Every colour a style draws, with what it is used for. */
function drawn(style: StyleFacts = {}): [ColourUse, string][] {
	const edges = Object.values(borderSides(style.border)).map((edge) => edge.colour);
	return [
		...(style.background ? [['background', style.background] as [ColourUse, string]] : []),
		...edges.map((colour): [ColourUse, string] => ['border', colour]),
		...(style.colour ? [['text', style.colour] as [ColourUse, string]] : [])
	];
}

/**
 * One colour with the theme token of its value: the exact value first, else the nearest within
 * what the tester takes for the same colour. Without one, the token the design itself draws it
 * with and the theme token of the nearest value say what is missing.
 */
function named(
	[use, colour]: [ColourUse, string],
	theme: Record<string, string>,
	design: Record<string, string>
): ColourToken {
	const names = Object.keys(theme);
	const nearest = (list: string[]) =>
		list.filter((name) => gap(theme[name], colour) === gap(theme[list[0]], colour));
	const byGap = [...names].sort(
		(one, other) => gap(theme[one], colour) - gap(theme[other], colour)
	);
	const exact = names.filter((name) => theme[name] === colour);
	const close = nearest(byGap.filter((name) => sameColour(theme[name], colour)));
	const token = pick(exact.length ? exact : close, use);
	if (token) return { use, colour, token };
	const own = pick(
		Object.keys(design).filter((name) => design[name] === colour),
		use
	);
	const near = pick(nearest(byGap), use);
	return {
		...{ use, colour },
		...(own ? { design: own } : {}),
		...(near ? { nearest: { token: near, colour: theme[near] } } : {})
	};
}

/** Pure: every colour one part draws, once for each use: its own box, its rows, its painted fills. */
export function partColours(
	part: PartRows,
	theme: Record<string, string>,
	design: Record<string, string> = {}
): ColourToken[] {
	const all = [
		...drawn(part.style),
		...part.rows.flatMap((row) => drawn(row.look?.style)),
		...(part.paints ?? []).flatMap((paint) => drawn({ background: paint.colour }))
	];
	const once = new Map(all.map((entry) => [entry.join(' '), entry]));
	return [...once.values()].map((entry) => named(entry, theme, design));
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
		if (!drawn || (theme[name] && sameColour(theme[name], drawn))) return name;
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
	design: Record<string, string> = {}
): Rows {
	const parts = rows.parts.map((part) => {
		const colours = partColours(part, theme, design);
		const mapped = part.rows.map((row) => {
			const paint = remapPaint(row.look?.paint, row.look?.style?.background, theme, design);
			return paint && row.look ? { ...row, look: { ...row.look, paint } } : row;
		});
		return { ...part, rows: mapped, ...(colours.length ? { colours } : {}) };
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
	return `The design of ${page} draws ${count} no token of the app's light theme has: ${[...missing.values()].join(', ')}. A worker may not write a literal colour, so no part can match them and no part work was started. Give theme tokens these values, or draw the design in theme values, then build again.`;
}
