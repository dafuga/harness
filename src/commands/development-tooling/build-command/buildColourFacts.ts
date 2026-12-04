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

/** One icon judged on the theme's values: its own colour, and the colours of its tile. */
function iconFacts(
	icon: PartIcon,
	mapped: (use: ColourUse, value: string) => string,
	style: <Shape extends StyleFacts>(value: Shape) => Shape
): PartIcon {
	return {
		...icon,
		...(icon.colour ? { colour: mapped('icon', icon.colour) } : {}),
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
