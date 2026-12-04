// @harness-uid u_kw7hf3onif
import { readFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import type { DesignBox } from '../buildPartRows.types';
import { elementBoxes } from '../designCropCandidates';
import type { Elements } from '../designCropCandidates.types';
import { paddedCropBoxes } from '../paddedCropBoxes';
import type { Picture } from './partPicture.types';

/** The plan's verdict on one crop, as its run records it: the elements it was cut around. */
interface CropVerdict {
	image: string;
	elementIds?: string[];
	separate?: boolean;
}

/**
 * Where a crop cut from separate places of the design holds its pieces, in the crop's own
 * pixels. The plan cuts each piece with its free space and leaves what lay between them white;
 * the pieces are found again as the plan found them, from its run and its element inventory.
 * None for a crop cut as one box, or when the run does not tell how the crop was cut.
 */
export async function cropPieces(
	crop: string,
	place: { x: number; y: number },
	board: { width: number; height: number }
): Promise<DesignBox[] | undefined> {
	const folder = dirname(crop);
	const run = JSON.parse(await readFile(join(folder, 'run.json'), 'utf8')) as {
		check?: { visual?: CropVerdict[] };
	};
	const cut = run.check?.visual?.find((verdict) => verdict.image === basename(crop));
	const ids = cut?.elementIds ?? [];
	if (!cut?.separate || ids.length < 2) return undefined;
	const elements = JSON.parse(await readFile(join(folder, 'elements.json'), 'utf8')) as Elements;
	const boxes = paddedCropBoxes(elements, elementBoxes(elements, ids, true), board);
	return boxes.map((box) => ({ ...box, x: box.x - place.x, y: box.y - place.y }));
}

/** Pure: a picture as the plan cuts a crop of separate pieces: each piece as drawn, white elsewhere. */
export function keepPieces(picture: Picture, pieces: DesignBox[]): Picture {
	const { width, height } = picture;
	const data = new Uint8Array(picture.data.length).fill(255);
	for (const piece of pieces) {
		const [left, right] = [Math.max(0, piece.x), Math.min(width, piece.x + piece.width)];
		const [top, bottom] = [Math.max(0, piece.y), Math.min(height, piece.y + piece.height)];
		for (let y = top; y < bottom && left < right; y++) {
			const [from, to] = [(y * width + left) * 4, (y * width + right) * 4];
			data.set(picture.data.subarray(from, to), from);
		}
	}
	return { width, height, data };
}
