// @harness-uid u_kw7hf3onif
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { BuildRows, PartRows } from './buildPartRows.types';
import { boxInCrop, cropPlace } from './part-tester/partPicture';
import { pictureFacts } from './part-tester/pictureFacts';
import { innerContent } from './part-tester/pictureInner';
import { pngPixels } from './part-tester/pngPixels';

/**
 * Where one part's design crop draws the content of its one painted box, measured as the tester
 * measures the built picture. A part without a box of its own (the page), a layout shell, whose
 * picture is judged in pieces, and a part whose crop cannot be read get no such fact.
 */
async function innerOf(part: PartRows, folder: string) {
	if (!part.picture || !part.box || part.shell) return undefined;
	try {
		const file = join(folder, part.picture);
		const picture = pngPixels(await readFile(file));
		const crop = { ...picture, box: boxInCrop(picture, part.box, await cropPlace(file)) };
		return innerContent(crop, pictureFacts(crop));
	} catch {
		return undefined;
	}
}

/**
 * The fixed rows with one more fact a picture alone gives: for a part whose crop shows one
 * painted box, such as a section that holds a single button, where the text and icons sit
 * inside that box. Element boxes do not tell it (the label of a button is the button), and a
 * built part that moves them inside the same box matched every other check: tracker drm77w, a
 * sign-out button whose centred icon and label were built left-aligned. The brief states the
 * fact and the tester fails a built picture that draws the block elsewhere. `folder` is the
 * plan folder that holds the crops.
 */
export async function withInnerContent(rows: BuildRows, folder: string): Promise<BuildRows> {
	const parts = await Promise.all(
		rows.parts.map(async (part): Promise<PartRows> => {
			const inner = await innerOf(part, folder);
			return inner ? { ...part, inner } : part;
		})
	);
	return { ...rows, parts };
}
