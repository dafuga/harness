// @harness-uid u_kw7hf3onif
/** Hues nearer than this many degrees are one colour to the look checks. */
export const hueFamily = 45;

/** Pure: the degrees between two hues, the short way round the colour wheel. */
export const hueGap = (one: number, other: number) => {
	const gap = Math.abs(one - other) % 360;
	return Math.min(gap, 360 - gap);
};

const ends = [15, 40, 70, 170, 200, 260, 290, 345];
const names = ['red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'pink'];

/** Pure: a hue in a word a worker can act on, with its degrees. */
export const hueName = (hue: number) =>
	`${names[ends.findIndex((end) => hue < end)] ?? 'red'} (hue ${Math.round(hue)})`;
