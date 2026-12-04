import type { Rgb } from '../../../src/commands/development-tooling/build-command/part-tester/partPicture.types';

/** What a drawn part looks like: its size, fill, and a border and corner radius when it has them. */
export interface DrawnPart {
	size: [number, number];
	back?: Rgb;
	fill?: Rgb;
	border?: Rgb;
	round?: number;
	/** A block of ink inside the part: left, top, width and height from the part's corner. */
	ink?: [number, number, number, number];
}
