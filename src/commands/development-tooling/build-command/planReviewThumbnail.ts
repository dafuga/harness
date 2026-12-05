// @harness-uid u_kw7hf3onif
import { pngBytes } from './part-tester/pngBytes';
import { pngPixels } from './part-tester/pngPixels';

/**
 * Pure: a crop shrunk to fit `width` by `height` for the plan review, each pixel the average of
 * the block it stands for. A crop already that small is returned as it is.
 */
export function planReviewThumbnail(png: Buffer, width = 240, height = 160): Buffer {
	const picture = pngPixels(png);
	const scale = Math.max(picture.width / width, picture.height / height);
	if (scale <= 1) return png;
	const [w, h] = [
		Math.max(1, Math.round(picture.width / scale)),
		Math.max(1, Math.round(picture.height / scale))
	];
	const data = new Uint8Array(w * h * 4);
	for (let y = 0; y < h; y++)
		for (let x = 0; x < w; x++) data.set(average(picture, block(x, y, scale)), (y * w + x) * 4);
	return pngBytes({ width: w, height: h, data });
}

const block = (x: number, y: number, scale: number) => ({
	left: Math.floor(x * scale),
	top: Math.floor(y * scale),
	right: Math.max(Math.floor(x * scale) + 1, Math.floor((x + 1) * scale)),
	bottom: Math.max(Math.floor(y * scale) + 1, Math.floor((y + 1) * scale))
});

function average(
	{ width, height, data }: ReturnType<typeof pngPixels>,
	{ left, top, right, bottom }: ReturnType<typeof block>
) {
	const sum = [0, 0, 0, 0];
	let count = 0;
	for (let y = top; y < Math.min(bottom, height); y++)
		for (let x = left; x < Math.min(right, width); x++) {
			for (let channel = 0; channel < 4; channel++)
				sum[channel] += data[(y * width + x) * 4 + channel];
			count++;
		}
	return sum.map((total) => Math.round(total / Math.max(1, count)));
}
