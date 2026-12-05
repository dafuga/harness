// @harness-uid u_kw7hf3onif
import type { PartRows, PartSurface } from './buildPartRows.types';
import type { PartIcon } from './part-tester/partIcon.types';
import type {
	ColourToken,
	ColourUse,
	StyleBorder,
	StyleEdge,
	StyleFacts,
	StyleRing
} from './part-tester/partStyle.types';
import { borderSides } from './part-tester/partStyleWords';

export type Colours = Record<string, string>;
/** One colour a style draws: its use, its value, and for a see-through ring its share in percent. */
export type Drawn = [use: ColourUse, colour: string, share?: number];

/** Every colour a style draws, with what it is used for. */
export function drawn(style: StyleFacts = {}): Drawn[] {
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

export const valued = (map: Colours, colour: string) =>
	Object.keys(map).filter((name) => map[name] === colour);

/**
 * The colour each icon of a part is drawn in, its other colours, and those of the tile around
 * it. Another colour is a role of the app only where the theme holds its value or the design
 * draws it with an --hx- token: any other is the asset's own, as a logo's colours are.
 */
export function iconColours(part: PartRows, theme: Colours, design: Colours): Drawn[] {
	const role = (colour: string) =>
		valued(theme, colour).length > 0 ||
		valued(design, colour).some((name) => name.startsWith('--hx-'));
	return (part.icons ?? []).flatMap((icon) => [
		...(icon.colour ? [['icon', icon.colour] as Drawn] : []),
		...(icon.others ?? []).filter(role).map((colour): Drawn => ['icon', colour]),
		...drawn(icon.tile)
	]);
}

/** One icon judged on the theme's values: its own colour, and the colours of its tile. */
function iconFacts(
	icon: PartIcon,
	mapped: (use: ColourUse, value: string) => string,
	style: <Shape extends StyleFacts>(value: Shape) => Shape
): PartIcon {
	return {
		...icon,
		...(icon.colour ? { colour: mapped('icon', icon.colour) } : {}),
		...(icon.others ? { others: icon.others.map((colour) => mapped('icon', colour)) } : {}),
		...(icon.tile ? { tile: style(icon.tile) } : {})
	};
}

/** A ring on the theme's value: its own colour, or the mix of the solid colour its token gives. */
function ringFacts(ring: StyleRing, mapped: (use: ColourUse, value: string) => string): StyleRing {
	if (!ring.solid) return { ...ring, colour: mapped('ring', ring.colour) };
	const solid = mapped('ring', ring.solid);
	const share = (ring.share ?? 100) / 100;
	const mix = (solid.match(/\d+/g) ?? []).map((part) => Number(part) * share + 255 * (1 - share));
	return { ...ring, solid, colour: `rgb(${mix.map(Math.round).join(',')})` };
}

/** Preserve every measured property except colours explicitly mapped by the build contract. */
export function applyColourFacts(part: PartRows, colours: ColourToken[]): PartRows {
	if (!colours.length) return part;
	if (!colours.some(({ replacement }) => replacement)) return { ...part, colours };
	const mapped = (use: ColourUse, value: string) =>
		colours.find((entry) => entry.use === use && entry.colour === value)?.replacement ?? value;
	const edge = (entry: StyleEdge) => ({ ...entry, colour: mapped('border', entry.colour) });
	const border = (entry: StyleBorder) =>
		'colour' in entry
			? edge(entry)
			: Object.fromEntries(Object.entries(entry).map(([side, value]) => [side, edge(value)]));
	const style = <Shape extends StyleFacts>(value: Shape): Shape => ({
		...value,
		...(value.placeholder ? { placeholder: mapped('placeholder', value.placeholder) } : {}),
		...(value.ring ? { ring: ringFacts(value.ring, mapped) } : {}),
		...(value.background ? { background: mapped('background', value.background) } : {}),
		...(value.border ? { border: border(value.border) } : {}),
		...(value.colour ? { colour: mapped('text', value.colour) } : {})
	});
	const box = (entry: PartSurface): PartSurface => ({
		...entry,
		...(entry.style ? { style: style(entry.style) } : {}),
		...(entry.ground ? { ground: mapped('background', entry.ground) } : {})
	});
	return {
		...part,
		colours,
		...(part.surfaces ? { surfaces: part.surfaces.map(box) } : {}),
		...(part.bands ? { bands: part.bands.map(box) } : {}),
		...(part.marks
			? { marks: part.marks.map((mark) => ({ ...mark, style: style(mark.style) })) }
			: {}),
		...(part.style ? { style: style(part.style) } : {}),
		rows: part.rows.map((row) =>
			row.look?.style ? { ...row, look: { ...row.look, style: style(row.look.style) } } : row
		),
		...(part.icons ? { icons: part.icons.map((icon) => iconFacts(icon, mapped, style)) } : {}),
		...(part.paints
			? {
					paints: part.paints.map((paint) =>
						paint.colour ? { ...paint, colour: mapped('background', paint.colour) } : paint
					)
				}
			: {})
	};
}
