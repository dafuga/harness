// @harness-uid u_kw7hf3onif
import { hex } from './buildColourTokens';
import type { PartIcon } from './part-tester/partIcon.types';
import type { ColourToken, ColourUse } from './part-tester/partStyle.types';
import { borderWords, radiusWords } from './part-tester/partStyleWords';

const clip = (value: string) => (value.length > 48 ? value.slice(0, 45) + '...' : value);

/** The entry of a part's colours that names this colour for this use. */
const entryOf = (colours: ColourToken[], use: ColourUse, colour: string) =>
	colours.find((entry) => entry.use === use && (entry.replacement ?? entry.colour) === colour);

/** A colour as a worker writes it: the theme token the part's colours name for it, else itself. */
function written(colours: ColourToken[], use: ColourUse, colour: string) {
	const named = entryOf(colours, use, colour);
	return named?.token ? `var(${named.token}) = ${hex(colour)}` : colour;
}

/** The box painted around an icon alone, in words; `id` names its design element. */
function tileWords(
	{ id, ...tile }: NonNullable<PartIcon['tile']>,
	colours: ColourToken[],
	named: boolean
) {
	const drawn = [
		`${tile.width}x${tile.height}px`,
		tile.background && `background ${written(colours, 'background', tile.background)}`,
		tile.border && borderWords(tile.border),
		tile.radius !== undefined && radiusWords(tile.radius)
	];
	return `on a tile${named ? ` (${id})` : ''} of ${drawn.filter(Boolean).join(', ')}`;
}

/** The colour of an icon, and each other colour of its shapes the theme has a token for. */
function colourWords({ colour, others = [] }: PartIcon, colours: ColourToken[]) {
	const named = others.filter((other) => entryOf(colours, 'icon', other)?.token);
	const rest = named.map((other) => written(colours, 'icon', other)).join(' and ');
	const main = colour && `colour ${written(colours, 'icon', colour)}`;
	return main && rest ? `${main}, other shapes in ${rest}` : main;
}

/** What is told of one icon: its canonical source name (when known), markup, size, colour and tile. */
function iconWords(icon: PartIcon, colours: ColourToken[], named = true) {
	const { name, mark, size, tile } = icon;
	const source = name && `hubIcons.${name} ($reports/utils/shared-primitives/hubIcons)`;
	const said = [
		source,
		mark,
		size && `${size.width}x${size.height}px`,
		colourWords(icon, colours),
		tile && tileWords(tile, colours, named)
	];
	return said.filter(Boolean).join('; ');
}

/** Pure: whether a contract names how its icons are painted; one written before does not. */
export const iconsPainted = (icons: PartIcon[] = []) =>
	icons.some((icon) => Boolean(icon.colour ?? icon.size ?? icon.tile));

/**
 * Pure: one line for each icon to draw: its markup, and the size, the colour (as the theme token
 * to write) and the tile the design draws it with. Icons drawn alike are told once, with how
 * many more there are.
 */
export function iconLines(icons: PartIcon[], colours: ColourToken[] = []): string[] {
	const alike = icons.map((icon) => iconWords(icon, colours, false));
	const first = icons.filter((_, at) => alike[at] && alike.indexOf(alike[at]) === at);
	return first.map((icon) => {
		const key = iconWords(icon, colours, false);
		const more = alike.filter((other) => other === key).length - 1;
		const also = more ? ` and ${more} more like it` : '';
		const beside = icon.by ? ` beside "${clip(icon.by)}"` : '';
		return `- icon${beside} (${icon.id})${also}: ${iconWords(icon, colours)}`;
	});
}

/** What a worker is told of icons a contract names with their size, colour and tile. */
export const paintedIconRule =
	'Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box.';
