// @harness-uid u_kw7hf3onif
import type { PartPicture, Rgb } from './partPicture.types';
import type { ColourToken } from './partStyle.types';

const key = (red: number, green: number, blue: number) => (red << 16) | (green << 8) | blue;
const rgb = (value: string) => (value.match(/\d+/g) ?? []).map(Number) as Rgb;

/** Remap only pixels whose approved source colour has one target across all of its uses. */
function paletteReplacements(colours: ColourToken[]) {
	const replacements = new Map<number, Rgb | undefined>();
	for (const { colour, replacement } of colours) {
		const source = key(...rgb(colour));
		const value = rgb(replacement ?? colour);
		const prior = replacements.get(source);
		replacements.set(
			source,
			replacements.has(source) && (!prior || key(...prior) !== key(...value)) ? undefined : value
		);
	}
	return replacements;
}

export function picturePalette(picture: PartPicture, colours: ColourToken[]): PartPicture {
	if (!colours.some(({ replacement }) => replacement)) return picture;
	const replacements = paletteReplacements(colours);
	const data = new Uint8Array(picture.data);
	const { x, y, width, height } = picture.box;
	for (let row = y; row < y + height; row++) {
		for (let col = x; col < x + width; col++) {
			const at = (row * picture.width + col) * 4;
			const target = replacements.get(key(data[at], data[at + 1], data[at + 2]));
			if (target && data[at + 3] === 255) data.set(target, at);
		}
	}
	return { ...picture, data };
}
