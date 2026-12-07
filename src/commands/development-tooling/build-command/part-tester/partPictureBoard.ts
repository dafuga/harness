// @harness-uid u_kw7hf3onif
import { readFile, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { inTheme, isDarkFile } from '../designSizes';
import type { DesignBox } from '../buildPartRows.types';
import { cropInside } from '../designCropFacts';
import { cutPicture, likestPlace, ownCut, reachAround } from './partPictureAlign';
import type { PicturePlace } from './partPictureAlign.types';
import { keepBuilt } from './partPictureBuilt';
import { pictureFailures } from './partPictureChecks';
import { cropRoots, keepPieces } from './partPicturePieces';
import { maskSlot } from './partShell';
import { comparePictures } from './pictureDifference';
import { pngBytes } from './pngBytes';
import { pngPixels } from './pngPixels';
import type { BoardShot, DesignProof, PartPicture, RenderRecord } from './partPicture.types';
import type { PartPage, PartReport } from './partTester.types';

/** How the failed check of a crop this computer draws otherwise started: older reports hold it. */
export const driftSeen =
	'the design crop does not match how this computer renders the design (fonts differ?)';

/** This computer's render of the design, when the stored crop differs from it, and why. */
export interface DesignDrift {
	/** The render, with the part's own box in it: the design the part is held against. */
	picture: PartPicture;
	/** Its file, kept with the report: the design picture of the pair. */
	shot: string;
	/** What differs, for the report's notes. */
	note: string;
}

/** The render the plan measured: its saved artboard and the size it was pictured at. */
async function planRender(
	folder: string,
	board?: DesignProof['board']
): Promise<RenderRecord | undefined> {
	// A part of another artboard is held against that artboard, saved beside the rows.
	if (board) return { ...board, html: await readFile(join(folder, board.html), 'utf8') };
	const text = await readFile(join(folder, 'artboard-render.json'), 'utf8').catch(() => undefined);
	if (text === undefined) return undefined;
	const { html, viewport } = JSON.parse(text) as Partial<RenderRecord>;
	if (!html || !viewport?.width || !viewport.height) return undefined;
	return { html: await readFile(join(folder, html), 'utf8'), viewport };
}

/**
 * The crop as this computer renders the plan's artboard, out of a picture of the region around
 * the plan's cut: another computer's fonts move a part a few pixels, so the cut most like the
 * crop is taken, nearest to the plan's own at `at`. It is cut as the plan cut the crop: a crop of
 * separate places keeps only its pieces, white between them, and the picture saved is the one
 * compared.
 */
async function renderedHere({ pieces, picture }: DesignProof, shot: string, at: PicturePlace) {
	const wide = pngPixels(await readFile(shot));
	const drawn = cutPicture(wide, likestPlace(wide, picture, at, pieces), picture);
	const kept = pieces ? keepPieces(drawn, pieces) : drawn;
	await writeFile(shot, pngBytes(kept));
	return { ...kept, box: picture.box };
}

/**
 * The part as this computer renders the plan's artboard, whole: its own box here, `own`, with
 * the room the crop shows around it. Other fonts draw a part taller or wider than the plan cut
 * it, and a cut of the crop's size loses an edge of it, which then reads as another corner or
 * border. It is cut out of the picture of the region around the plan's cut; a part that reaches
 * past that region is pictured again, alone. The picture saved is the one compared.
 */
async function ownRender(
	board: NonNullable<PartPage['board']>,
	wide: BoardShot,
	own: DesignBox,
	room: number[]
) {
	const { clip, box } = ownCut(own, room, wide.viewport);
	if (!cropInside(clip, wide.clip)) {
		await board({ ...wide, clip, roots: [] });
		return { ...pngPixels(await readFile(wide.shot)), box };
	}
	const at = { x: clip.x - wide.clip.x, y: clip.y - wide.clip.y };
	const drawn = cutPicture(pngPixels(await readFile(wide.shot)), at, clip);
	await writeFile(wide.shot, pngBytes(drawn));
	return { ...drawn, box };
}

/**
 * The elements the part's box is measured by where this computer draws it: the roots the plan
 * cut its crop around. None for a part that leaves a place open, a slot or a shell's: the tester
 * fills that place at the plan's size, so the built part is pictured at the size the plan drew
 * and its design is cut at that size too. None for a part of another artboard than the one the
 * plan measured, nor for a crop of separate places: those are found by their picture.
 */
async function partRoots(proof: DesignProof) {
	const { crop, board, pieces, picture, place } = proof;
	const open = proof.own ?? proof.mask ?? proof.slots?.[0];
	if (board || pieces || open || !place) return undefined;
	const box = { ...picture.box, x: place.x + picture.box.x, y: place.y + picture.box.y };
	return cropRoots(crop, box).catch(() => undefined);
}

/** The plan's saved artboard behind a crop: a dark crop was cut from it shown in the dark theme. */
async function themedRender({ crop, board }: DesignProof) {
	const found = await planRender(dirname(crop), board);
	const theme = isDarkFile(crop) ? 'dark' : 'light';
	return found && { ...found, html: inTheme(found.html, theme) };
}

/**
 * Before a built part is compared: the saved crop against the same region of the plan's saved
 * artboard as this computer renders it now, in the browser that is already open. A crop cut on
 * a computer with other fonts differs from it, and no part built here could match that crop;
 * the plan's approved artboard is the same, so the built part is held against this computer's
 * render of it instead, and the difference is noted. That render is cut to the part's own box
 * here when the plan tells which elements the part is, else where it is most like the crop.
 * Nothing when they agree, and nothing when the plan saved no artboard or did not record where
 * it cut the crop.
 */
export async function designDrift(
	proof: DesignProof,
	page: PartPage | undefined,
	report: Pick<PartReport, 'screenshots'>
): Promise<DesignDrift | undefined> {
	const { picture, place, crop } = proof;
	const board = page?.board?.bind(page);
	const render = place && board ? await themedRender(proof) : undefined;
	if (!render || !place || !board) return undefined;
	const cut = { ...place, width: picture.width, height: picture.height };
	const around = reachAround(cut, render.viewport);
	const raw = proof.shot.replace(/\.built\.png$/, '.design.png');
	const wide = { ...render, clip: around.clip, shot: raw, roots: await partRoots(proof) };
	const own = await board(wide);
	const now = own
		? await ownRender(board, wide, own, proof.room)
		: await renderedHere(proof, raw, around.at);
	// Kept under its real size, as the built picture is: here the part may be taller than its crop.
	const shot = await keepBuilt(raw, now);
	report.screenshots.push(shot);
	const [wanted, fresh] = maskSlot(proof.mask, [picture, now]);
	const measure = { crop, built: shot, ...comparePictures(wanted, fresh) };
	const [first] = pictureFailures(measure, basename(crop), '');
	if (!first) return undefined;
	const view = `${render.viewport.width}x${render.viewport.height}`;
	const differs = `the crop has ${first.expected}; rendered here: ${first.seen}`;
	const note = `the design crop ${basename(crop)} differs from how this computer renders the plan's saved artboard at ${view} (${differs}): the built part is held against this computer's render, ${basename(shot)}`;
	return { picture: now, shot, note };
}
