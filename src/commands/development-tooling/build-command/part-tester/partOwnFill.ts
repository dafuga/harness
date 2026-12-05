// @harness-uid u_kw7hf3onif
import { readFile } from 'node:fs/promises';
import type { DesignBox } from '../buildPartRows.types';
import { standaloneBackgroundFailure } from './partPictureChecks';
import { outsideBox } from './partShell';
import { dominant, tones } from './pictureColour';
import { backgroundColour, edgeRing } from './pictureFrame';
import { pngPixels } from './pngPixels';
import type { DesignProof, PartPicture, PictureFacts, Rgb } from './partPicture.types';
import type { RowFailure } from './partTester.types';

/**
 * Pure: the colour a part paints just inside its own edges, on a picture of its example render.
 * A layout's slot inside its box is left out, as the picture proof leaves it out: a child that
 * covers most of a dialog frame is not the frame's fill. None when the slot leaves nothing of
 * that ring: such a part shows no fill of its own to read.
 */
export function ownFill(picture: PartPicture, mask?: DesignBox): Rgb | undefined {
	if (!mask) return backgroundColour(picture);
	const { box } = picture;
	const slot = { ...mask, x: box.x + mask.x, y: box.y + mask.y };
	return dominant(
		tones(
			picture,
			edgeRing(box).flatMap((strip) => outsideBox(strip, slot))
		)
	);
}

/** Pure: a part that must paint its own fill fails when its example render shows another. */
export function ownFillFailure(
	design: PictureFacts,
	{ example, mask }: { example: PartPicture; mask?: DesignBox },
	row: string,
	viewport: string
): RowFailure[] {
	const seen = ownFill(example, mask);
	return seen ? standaloneBackgroundFailure(design, seen, row, viewport) : [];
}

/** Check a standalone part's own background on the real page before the backdrop override. */
export async function standaloneFill(
	proof: DesignProof,
	design: PictureFacts,
	row: string,
	viewport: string
): Promise<RowFailure[]> {
	if (!proof.mustFill || !proof.example || proof.whole) return [];
	const raw = await readFile(proof.example).catch(() => undefined);
	if (!raw) return [];
	const shot = pngPixels(raw);
	const box = proof.own ?? { x: 0, y: 0, width: shot.width, height: shot.height };
	return ownFillFailure(design, { example: { ...shot, box }, mask: proof.mask }, row, viewport);
}
