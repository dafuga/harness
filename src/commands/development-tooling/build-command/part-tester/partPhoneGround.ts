// @harness-uid u_kw7hf3onif
import { areaFailures, backgroundFailures } from './partPictureChecks';
import { pictureFacts } from './pictureFacts';
import { pngPixels } from './pngPixels';
import type { PictureFacts } from './partPicture.types';
import type { RowFailure, Viewport } from './partTester.types';
import type { NarrowSize } from '../designSizes';

/** Pure: what one saved screen paints, as numbers: the colour behind it and its large areas. */
export function screenFacts(png: Buffer): PictureFacts {
	const picture = pngPixels(png);
	const { width, height } = picture;
	return pictureFacts({ ...picture, box: { x: 0, y: 0, width, height } });
}

/**
 * Pure: the page's first narrow screen as painted against the approved artboard of that size: the colour
 * behind the content and the large areas of colour. Rows hold the texts, icons and places, and
 * say nothing of a page or a card painted in another colour.
 */
export function groundFailures(
	design: PictureFacts | undefined,
	built: PictureFacts | undefined,
	{ row, view, which }: { row: string; view: Viewport; which: NarrowSize }
): RowFailure[] {
	if (!design || !built) return [];
	const viewport = `${view.width}x${view.height}`;
	const said = [...backgroundFailures(design, built), ...areaFailures(design, built)];
	return said.map(([expected, seen]) => ({
		...{ row, check: which, viewport },
		expected: `on the whole ${which} screen, as the approved ${which} artboard paints it: ${expected}`,
		seen
	}));
}
