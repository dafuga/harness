// @harness-uid u_kw7hf3onif
import { readFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import type { DesignBox } from '../buildPartRows.types';
import type { TextMode } from './captureText';
import type { CropCut, Picture } from './partPicture.types';
import type { PartJudgeInput } from './partTester.types';
import { pngPixels } from './pngPixels';

/** Neighbours this far apart in a channel have an edge between them. */
const edgeStep = 24;
/** A pixel whose channels lie this much further apart across an edge has a colour fringe. */
const fringeSpread = 0.3;
/** Fewer edge pixels tell nothing; from this share of fringed ones the text is LCD text. */
const [leastEdges, lcdShare] = [40, 0.1];

/** How far a pixel lies from its left neighbour to its right one, in each channel with an edge. */
function shares(data: Uint8Array, at: number): number[] {
	const found: number[] = [];
	for (let channel = 0; channel < 3; channel++) {
		const span = data[at + 4 + channel] - data[at - 4 + channel];
		if (Math.abs(span) >= edgeStep)
			found.push((data[at + channel] - data[at - 4 + channel]) / span);
	}
	return found;
}

/**
 * Pure: the text mode a picture was taken in, read inside `box` when one is given. In gray
 * antialiasing a pixel on an edge lies the same share of the way between its neighbours in every
 * channel; LCD text covers each channel's subpixel on its own, so the shares differ. Retained
 * pictures split cleanly: at most 3% of the edge pixels are fringed in gray, 20% or more in LCD.
 * A picture with too few edges to tell is gray.
 */
export function pictureTextMode({ width, height, data }: Picture, box?: DesignBox): TextMode {
	const { x, y } = box ?? { x: 0, y: 0 };
	const right = Math.min(width - 1, box ? x + box.width : width);
	const bottom = Math.min(height, box ? y + box.height : height);
	let [edges, fringed] = [0, 0];
	for (let row = Math.max(0, y); row < bottom; row++)
		for (let column = Math.max(1, x); column < right; column++) {
			const found = shares(data, (row * width + column) * 4);
			if (found.length < 2) continue;
			edges++;
			if (Math.max(...found) - Math.min(...found) > fringeSpread) fringed++;
		}
	return edges >= leastEdges && fringed / edges >= lcdShare ? 'lcd' : 'gray';
}

/** Where the plan cut a crop from its artboard, as its `run.json` records; none when untold. */
async function cutPlace(crop: string): Promise<{ x: number; y: number } | undefined> {
	const text = await readFile(join(dirname(crop), 'run.json'), 'utf8');
	const run = JSON.parse(text) as { crops?: CropCut[]; result?: { pictures?: CropCut[] } };
	return (run.crops ?? run.result?.pictures ?? []).find((cut) => cut.file === basename(crop));
}

/** The region of its crop that a part without a box of its own, the page, is judged in. */
async function ownRegion(
	crop: string,
	rows: PartJudgeInput['rows']
): Promise<DesignBox | undefined> {
	if (rows.box || !rows.region) return undefined;
	const place = await cutPlace(crop).catch(() => undefined);
	return place && { ...rows.region, x: rows.region.x - place.x, y: rows.region.y - place.y };
}

/**
 * The text mode the tester's browser draws in for one part. Every plan is pictured in gray now,
 * and so is the built part. A plan pictured before that on a Linux computer may hold a crop with
 * LCD text: a part held against such a crop is pictured with LCD text too, as it was when the
 * crop was cut, so no stored plan needs a new crop. The page is read inside the region its rows
 * lie in: a dialog's artboard shows gray text in the dialog and LCD text on the page behind it.
 */
export async function partTextMode({
	picture,
	rows
}: Pick<PartJudgeInput, 'picture' | 'rows'>): Promise<TextMode> {
	if (!picture || picture.none) return 'gray';
	try {
		const pixels = pngPixels(await readFile(picture.crop));
		return pictureTextMode(pixels, await ownRegion(picture.crop, rows));
	} catch {
		return 'gray';
	}
}
