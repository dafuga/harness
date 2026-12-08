// @harness-uid u_kw7hf3onif
import type { DesignBox } from '../buildPartRows.types';
import { pictureLimits } from './pictureLimits';
import type { Lab, PaletteColour, Picture, Rgb, Tone, Tones } from './partPicture.types';

/** Colours nearer than this are one colour of a palette: antialiasing around a flat colour. */
export const paletteRadius = 8;
/**
 * A colour over this share of the counted pixels is a flat area, not antialiasing: it is one
 * colour with another only when a person barely tells the two apart. The share is the one a
 * colour area is judged from, so every area the picture proof judges is listed on its own.
 */
export const flatArea = { share: pictureLimits.areaShare, radius: 2 };

const linear = (value: number) => {
	const v = value / 255;
	return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};
const curve = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);

/** Pure: a colour in CIE Lab (D65). */
export function lab([red, green, blue]: Rgb): Lab {
	const [r, g, b] = [linear(red), linear(green), linear(blue)];
	const x = curve((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047);
	const y = curve(0.2126 * r + 0.7152 * g + 0.0722 * b);
	const z = curve((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
	return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

/** Pure: how different two colours look (CIE76): 2 is barely visible, 10 is plainly another. */
export const gap = (one: Lab, other: Lab) =>
	Math.hypot(one[0] - other[0], one[1] - other[1], one[2] - other[2]);

/** Pure: the same, for two colours given as red, green and blue. */
export const rgbGap = (one: Rgb, other: Rgb) => gap(lab(one), lab(other));

/** Pure: every colour of some areas of a picture, counted in steps of 8 a channel. */
export function tones({ data, width, height }: Picture, areas: DesignBox[]): Tones {
	const bins = new Map<number, [number, number, number, number]>();
	let total = 0;
	for (const area of areas) {
		const [right, bottom] = [Math.min(width, area.x + area.width), area.y + area.height];
		for (let y = Math.max(0, area.y); y < Math.min(height, bottom); y++)
			for (let x = Math.max(0, area.x); x < right; x++) {
				const i = (y * width + x) * 4;
				const key = ((data[i] >> 3) << 10) | ((data[i + 1] >> 3) << 5) | (data[i + 2] >> 3);
				const bin = bins.get(key) ?? [0, 0, 0, 0];
				if (!bin[0]) bins.set(key, bin);
				bin[0]++;
				for (const c of [1, 2, 3]) bin[c] += data[i + c - 1];
				total++;
			}
	}
	const list = [...bins.values()].map(([count, r, g, b]): Tone => {
		const rgb: Rgb = [Math.round(r / count), Math.round(g / count), Math.round(b / count)];
		return { rgb, lab: lab(rgb), count };
	});
	return { bins: list.sort((one, other) => other.count - one.count), total };
}

/**
 * Pure: the colours a person sees in those tones, largest area first. Near colours are one: the
 * antialiasing around a flat colour. An area flat from the share `flat` keeps its own share
 * beside any colour a person tells from it, so two pictures of one part list their areas alike.
 */
export function palette(
	{ bins, total }: Tones,
	radius = paletteRadius,
	flat = flatArea.share
): PaletteColour[] {
	const groups: { tone: Tone; count: number }[] = [];
	for (const tone of bins) {
		const reach = tone.count >= flat * total ? Math.min(radius, flatArea.radius) : radius;
		const home = groups.find((group) => gap(group.tone.lab, tone.lab) <= reach);
		if (home) home.count += tone.count;
		else groups.push({ tone, count: tone.count });
	}
	return groups
		.sort((one, other) => other.count - one.count)
		.map(({ tone, count }) => ({ rgb: tone.rgb, share: total ? count / total : 0 }));
}

/**
 * Pure: the colour most of those tones are, or none when there are no pixels. It is asked of
 * rings and lines a few pixels wide, where one pixel is a large share: near colours are one.
 */
export const dominant = (seen: Tones): Rgb | undefined =>
	palette(seen, paletteRadius, Infinity)[0]?.rgb;

/** Pure: the share of those tones that looks like one colour. */
export function nearShare({ bins, total }: Tones, colour: Rgb, within: number): number {
	const wanted = lab(colour);
	const near = bins.filter((tone) => gap(tone.lab, wanted) <= within);
	return total ? near.reduce((sum, tone) => sum + tone.count, 0) / total : 0;
}

/** Pure: the colour is a mix of the two others, as the pixel on an antialiased edge is. */
export function between(colour: Rgb, one: Rgb, other: Rgb, slack = 4): boolean {
	const [p, a, b] = [lab(colour), lab(one), lab(other)];
	const length = gap(a, b);
	if (length < 1) return gap(p, a) <= slack;
	const along = a.reduce((sum, value, i) => sum + (p[i] - value) * (b[i] - value), 0) / length;
	const off = Math.sqrt(Math.max(0, gap(p, a) ** 2 - along ** 2));
	return along >= -slack && along <= length + slack && off <= slack;
}

const hueEnds = [15, 45, 70, 170, 200, 260, 290, 345];
const hueNames = ['red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'pink'];

function greyName(light: number) {
	if (light > 0.97) return 'white';
	if (light < 0.12) return 'black';
	if (light > 0.8) return 'light grey';
	return light > 0.4 ? 'grey' : 'dark grey';
}

/** The hue of a colour that is not grey, in degrees. */
function hueOf([r, g, b]: Rgb): number {
	const [max, chroma] = [Math.max(r, g, b), Math.max(r, g, b) - Math.min(r, g, b)];
	if (max === r) return ((((g - b) / chroma) % 6) * 60 + 360) % 360;
	return max === g ? ((b - r) / chroma + 2) * 60 : ((r - g) / chroma + 4) * 60;
}

/** A hue in a word, brown when it is a dark orange, with how light or dark it is. */
function hueWord(hue: number, light: number): string {
	const brown = hue >= 15 && hue < 50 && light < 0.45;
	const name = brown ? 'brown' : (hueNames[hueEnds.findIndex((end) => hue < end)] ?? 'red');
	if (light > 0.8) return `light ${name}`;
	return light < (brown ? 0.28 : 0.35) ? `dark ${name}` : name;
}

/** Pure: a colour in words a person would use, such as light yellow or dark brown. */
export function colourName(rgb: Rgb): string {
	const [max, min] = [Math.max(...rgb), Math.min(...rgb)];
	const [light, chroma] = [(max + min) / 510, max - min];
	const strength = chroma / (255 - Math.abs(max + min - 255) + 1);
	if (chroma < 14 || strength < 0.1) return greyName(light);
	const word = hueWord(hueOf(rgb), light);
	// A weak colour is a grey with a tint: a person would not call it blue or yellow.
	const tint = strength < 0.3 && !word.endsWith('brown');
	return tint ? `${greyName(light)} tinted ${word.replace(/^(light|dark) /, '')}` : word;
}

/** Pure: a colour as a worker can write it and a person can read it. */
export const paint = (rgb: Rgb) => `rgb(${rgb.join(',')}) (${colourName(rgb)})`;
