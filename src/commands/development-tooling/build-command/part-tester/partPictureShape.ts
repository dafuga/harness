// @harness-uid u_kw7hf3onif
import { pictureLimits as limits } from './pictureLimits';
import type { PictureFacts, PictureSaid } from './partPicture.types';

/** Pure: the part's own box against the design's: each side within 2px or 4%. */
export function sizeFailures(design: PictureFacts, built: PictureFacts): PictureSaid[] {
	const near = (wanted: number, seen: number) =>
		Math.abs(wanted - seen) <= Math.max(limits.sizePx, limits.sizeShare * wanted);
	if (near(design.width, built.width) && near(design.height, built.height)) return [];
	return [
		[
			`the part ${design.width}x${design.height} px, the size the design crop draws it (each side within ${limits.sizePx}px or ${limits.sizeShare * 100}%)`,
			`${built.width}x${built.height} px`
		]
	];
}

/** Pure: where the text and icons sit inside the part, and the box they take. */
export function contentFailures(design: PictureFacts, built: PictureFacts): PictureSaid[] {
	const [wanted, seen] = [design.content, built.content];
	if (!wanted && !seen) return [];
	const words = (box: PictureFacts['content']) =>
		box
			? `${box.width}x${box.height} px at ${box.x},${box.y} from its top left corner`
			: 'nothing drawn on the background';
	const reach = (size: number) => Math.max(limits.contentPx, limits.contentShare * size);
	const same =
		wanted &&
		seen &&
		Math.abs(wanted.x - seen.x) <= reach(design.width) &&
		Math.abs(wanted.width - seen.width) <= reach(design.width) &&
		Math.abs(wanted.y - seen.y) <= reach(design.height) &&
		Math.abs(wanted.height - seen.height) <= reach(design.height);
	if (same) return [];
	return [[`the content (text and icons) ${words(wanted)}, as in the design crop`, words(seen)]];
}
