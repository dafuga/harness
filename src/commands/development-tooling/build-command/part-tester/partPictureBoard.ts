// @harness-uid u_kw7hf3onif
import { readFile, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { inTheme, isDarkFile } from '../designSizes';
import { cutPicture, likestPlace, reachAround } from './partPictureAlign';
import type { PicturePlace } from './partPictureAlign.types';
import { pictureFailures } from './partPictureChecks';
import { keepPieces } from './partPicturePieces';
import { maskSlot } from './partShell';
import { comparePictures } from './pictureDifference';
import { pngBytes } from './pngBytes';
import { pngPixels } from './pngPixels';
import type { DesignProof, PartPicture, RenderRecord } from './partPicture.types';
import type { PartPage, PartReport } from './partTester.types';

/** How the failed check of a crop this computer draws otherwise started: older reports hold it. */
export const driftSeen =
	'the design crop does not match how this computer renders the design (fonts differ?)';

/** This computer's render of the design, when the stored crop differs from it, and why. */
export interface DesignDrift {
	/** The render, with the part's box where the crop has it: the design the part is held against. */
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
	return kept;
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
 * render of it instead, cut where the part lies here, and the difference is noted. Nothing when they agree, and nothing when
 * the plan saved no artboard or did not record where it cut the crop.
 */
export async function designDrift(
	proof: DesignProof,
	page: PartPage | undefined,
	report: Pick<PartReport, 'screenshots'>
): Promise<DesignDrift | undefined> {
	const { picture, place, crop } = proof;
	const render = place && page?.board ? await themedRender(proof) : undefined;
	if (!render || !place || !page?.board) return undefined;
	const size = `${picture.width}x${picture.height}`;
	const shot = proof.shot.replace(/\.built\.png$/, `.design-${size}.png`);
	const cut = { ...place, width: picture.width, height: picture.height };
	const around = reachAround(cut, render.viewport);
	await page.board({ ...render, clip: around.clip, shot });
	report.screenshots.push(shot);
	const now = { ...(await renderedHere(proof, shot, around.at)), box: picture.box };
	const [wanted, fresh] = maskSlot(proof.mask, [picture, now]);
	const measure = { crop, built: shot, ...comparePictures(wanted, fresh) };
	const [first] = pictureFailures(measure, basename(crop), '');
	if (!first) return undefined;
	const view = `${render.viewport.width}x${render.viewport.height}`;
	const differs = `the crop has ${first.expected}; rendered here: ${first.seen}`;
	const note = `the design crop ${basename(crop)} differs from how this computer renders the plan's saved artboard at ${view} (${differs}): the built part is held against this computer's render, ${basename(shot)}`;
	return { picture: now, shot, note };
}
