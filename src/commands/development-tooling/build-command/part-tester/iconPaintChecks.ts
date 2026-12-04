// @harness-uid u_kw7hf3onif
import type { PartIcon, SeenIcon } from './partIcon.types';
import type { LookSaid } from './partLook.types';
import type { StyleMiss } from './partStyle.types';
import type { Rgb } from './partPicture.types';
import { styleMisses } from './partStyleChecks';
import { rgbGap } from './pictureColour';
import { styleWords } from './partStyleWords';

type Size = NonNullable<PartIcon['size']>;

/**
 * How far an icon's colour may lie from the design's (CIE76) and still be the same to a person:
 * an icon is a thin line, so two dark inks or two greys of one theme read alike. Measured on
 * kept builds: icons a person saw in the wrong colour lay 27 to 57 apart (green built in the text
 * colour, grey built in the link colour), icons of parts that passed 4 to 18.
 */
export const iconColourReach = 20;

/** An icon is the design's size within 3px or 20 percent, as any small box is judged. */
const near = (wanted: number, drawn: number) =>
	Math.abs(wanted - drawn) <= Math.max(3, wanted * 0.2);
const rgb = (colour: string) => (colour.match(/\d+/g) ?? []).map(Number) as Rgb;
const sized = ({ width, height }: Size) => `at ${width}x${height}px`;

/** A built icon in another colour than the design draws it in. */
function colourMiss({ colour }: PartIcon, built: SeenIcon): StyleMiss[] {
	if (!colour || !built.colour) return [];
	if (rgbGap(rgb(colour), rgb(built.colour)) <= iconColourReach) return [];
	return [[`drawn in ${colour}`, `drawn in ${built.colour}`]];
}

/** A built icon laid out larger or smaller than the design lays it out. */
function sizeMiss({ size }: PartIcon, built: SeenIcon): StyleMiss[] {
	if (!size || !built.size) return [];
	const same = near(size.width, built.size.width) && near(size.height, built.size.height);
	return same ? [] : [[sized(size), sized(built.size)]];
}

/**
 * A tile the design paints around the icon alone: the build paints one, of that background,
 * border, corners and size. A built icon the tester read no size for was not read for a tile.
 */
function tileMiss({ tile }: PartIcon, built: SeenIcon): StyleMiss[] {
	if (!tile || !built.size) return [];
	if (!built.tile)
		return [[`on a tile of ${styleWords(tile)}`, 'on no tile: no box is painted around it alone']];
	const misses = styleMisses(tile, built.tile);
	const told = (side: 0 | 1) => `on a tile of ${misses.map((miss) => miss[side]).join(', ')}`;
	return misses.length ? [[told(0), told(1)]] : [];
}

/**
 * Pure: how a built icon is painted against its design icon: its colour (plainly another, not a
 * shade a person cannot tell on a thin line), its size and its tile, a painted box like any. Only what the contract names is judged: one written before
 * icons had these facts fails no part on them. Nothing when the two agree.
 */
export function iconPaintSaid(icon: PartIcon, built: SeenIcon): LookSaid {
	const misses = [colourMiss, sizeMiss, tileMiss].flatMap((miss) => miss(icon, built));
	if (!misses.length) return undefined;
	const beside = icon.by ? ` beside "${icon.by}"` : '';
	return [
		`the icon${beside} (${icon.id}) ${misses.map(([wanted]) => wanted).join(', ')}, as the design has it`,
		misses.map(([, seen]) => seen).join(', ')
	];
}
