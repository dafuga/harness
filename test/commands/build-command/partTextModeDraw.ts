import type {
	Picture,
	Rgb
} from '../../../src/commands/development-tooling/build-command/part-tester/partPicture.types';
import { flat, png, tones } from './partPictureDraw';

/** How much of the pixel column starting at `x` a stem from `left` to `right` covers. */
const cover = (x: number, left: number, right: number) =>
	Math.max(0, Math.min(x + 1, right) - Math.max(x, left));

/**
 * Lines of upright stems, as a line of text is to a browser: 1.4 pixels wide, each at another
 * part of a pixel. In gray every channel of an edge pixel is covered alike; with LCD text each
 * channel is covered where its own third of the pixel lies, so its edges are coloured.
 */
export function stems(mode: 'gray' | 'lcd', size = [120, 24], ink: Rgb = tones.ink): Picture {
	const [width, height] = size;
	const picture = flat(width, height, tones.page);
	for (let y = 4; y < height - 4; y++)
		for (let x = 0; x < width; x++) {
			const left = Math.floor(x / 6) * 6 + 2 + (Math.floor(x / 6) % 5) / 5;
			const shift = (channel: number) => (mode === 'lcd' ? (channel - 1) / 3 : 0);
			const rgb = tones.page.map((back, channel) => {
				const covered = cover(x + shift(channel), left, left + 1.4);
				return Math.round(back + covered * (ink[channel] - back));
			});
			picture.data.set([...rgb, 255], (y * width + x) * 4);
		}
	return picture;
}

/** Lay one picture into another with its top left corner at `x`, `y`. */
export function laid(onto: Picture, picture: Picture, x: number, y: number): Picture {
	for (let row = 0; row < picture.height; row++) {
		const from = row * picture.width * 4;
		const line = picture.data.subarray(from, from + picture.width * 4);
		onto.data.set(line, ((y + row) * onto.width + x) * 4);
	}
	return onto;
}

/** The PNG file of a picture, as a plan folder holds a crop. */
export function pngOf({ width, height, data }: Picture): Buffer {
	const rows = Array.from({ length: height }, (_, row) => [
		0,
		...data.subarray(row * width * 4, (row + 1) * width * 4)
	]);
	return png(width, 6, rows);
}
