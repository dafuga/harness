// @harness-uid u_kw7hf3onif
import { areaFailures, backgroundFailures } from './partPictureChecks';
import { pictureFacts } from './pictureFacts';
import { pngPixels } from './pngPixels';
import type { PictureFacts } from './partPicture.types';
import type { RowFailure } from './partTester.types';

/** Pure: what one saved screen paints, as numbers: the colour behind it and its large areas. */
export function screenFacts(png: Buffer): PictureFacts {
	const picture = pngPixels(png);
	const { width, height } = picture;
	return pictureFacts({ ...picture, box: { x: 0, y: 0, width, height } });
}

/**
 * Pure: the page's first phone screen as painted against the approved phone artboard: the colour
 * behind the content and the large areas of colour. Rows hold the texts, icons and places, and
 * say nothing of a page or a card painted in another colour.
 */
export function groundFailures(
	design: PictureFacts | undefined,
	built: PictureFacts | undefined,
	row: string,
	viewport: string
): RowFailure[] {
	if (!design || !built) return [];
	const said = [...backgroundFailures(design, built), ...areaFailures(design, built)];
	return said.map(([expected, seen]) => ({
		...{ row, check: 'phone' as const, viewport },
		expected: `on the whole phone screen, as the approved phone artboard paints it: ${expected}`,
		seen
	}));
}
