// @harness-uid u_kw7hf3onif
import { lab } from './part-tester/pictureColour';
import type { Rgb } from './part-tester/partPicture.types';

/** A token this little further from the design than the nearest one is as near to the eye. */
const asNear = 1;
/** A colour with less Lab chroma than this is a grey: its hue says nothing. */
const greyChroma = 4;

/** The Lab hue of a colour in degrees; none for a grey. */
function hue(colour: Rgb): number | undefined {
	const [, a, b] = lab(colour);
	return Math.hypot(a, b) > greyChroma ? (Math.atan2(b, a) * 180) / Math.PI : undefined;
}

/** How far a token's hue lies from the wanted one; the furthest when the token is a grey. */
function turn(wanted: number, colour: Rgb): number {
	const seen = hue(colour);
	if (seen === undefined) return 180;
	const apart = Math.abs(wanted - seen) % 360;
	return Math.min(apart, 360 - apart);
}

/**
 * Pure: of tokens listed nearest first, the names to choose from. For a grey, the nearest ones.
 * For a colour, among the tokens about as near as the nearest, those closest to its hue: a pale
 * orange badge is not named gold for a difference no eye sees.
 */
export function nearestInHue(
	close: { name: string; distance: number }[],
	board: Rgb,
	colourOf: (name: string) => Rgb
): string[] {
	const best = close[0]?.distance ?? 0;
	const wanted = hue(board);
	const near = close.filter(
		({ distance }) => distance <= best + (wanted === undefined ? 0 : asNear)
	);
	const turns = near.map(({ name }) => (wanted === undefined ? 0 : turn(wanted, colourOf(name))));
	const least = Math.min(...turns);
	if (wanted !== undefined && least === 180)
		return near.filter(({ distance }) => distance === best).map(({ name }) => name);
	return near.filter((_, at) => turns[at] === least).map(({ name }) => name);
}
