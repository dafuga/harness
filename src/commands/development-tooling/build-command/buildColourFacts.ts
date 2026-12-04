// @harness-uid u_kw7hf3onif
import type { PartRows } from './buildPartRows.types';
import type { PartIcon } from './part-tester/partIcon.types';
import type {
	ColourToken,
	ColourUse,
	StyleBorder,
	StyleEdge,
	StyleFacts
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
		...(value.background ? { background: mapped('background', value.background) } : {}),
		...(value.border ? { border: border(value.border) } : {}),
		...(value.colour ? { colour: mapped('text', value.colour) } : {})
	});
	return {
		...part,
		colours,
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
