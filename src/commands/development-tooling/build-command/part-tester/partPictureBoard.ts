// @harness-uid u_kw7hf3onif
import { readFile, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { inTheme, isDarkFile } from '../designSizes';
import type { DesignBox } from '../buildPartRows.types';
import { cropInside } from '../designCropFacts';
import { frameGapNote } from './partFrameGap';
import { cutPicture, likestPlace, ownCut, planSized, reachAround } from './partPictureAlign';
import type { PicturePlace } from './partPictureAlign.types';
import { keepBuilt } from './partPictureBuilt';
import { pictureFailures } from './partPictureChecks';
import { cropRoots, keepPieces, regionRoots } from './partPicturePieces';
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
	/** The part's frame at another size here than in the plan: what a failed picture is told. */
	gap?: string;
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
 * The places a part leaves open inside its own box, a shell's slot or a container's, and whether
 * the part's own box here places them. One such place lies between the part's own edges, so it
 * is found by them. Several do not tell which of them this computer draws larger, and a shell
 * whose own region is cut out of what it renders is pictured at the plan's place in that.
 */
function openPlaces({ own, mask, slots = [] }: DesignProof) {
	const inside = [...(mask ? [mask] : []), ...slots];
	return { inside, placed: !own && inside.length < 2 };
}

/**
 * The part as this computer renders the plan's artboard, whole: its own box here, `own`, with
 * the room the crop shows around it. Other fonts draw a part taller or wider than the plan cut
 * it, and a cut of the crop's size loses an edge of it, which then reads as another corner or
 * border. It is cut out of the picture of the region around the plan's cut; a part that reaches
 * past that region is pictured again, alone. A part that leaves a place open is built with that
 * place at the plan's size, so its design is brought to that size around the place: its own
 * edges here stay. The picture saved is the one compared.
 */
async function ownRender(
	board: NonNullable<PartPage['board']>,
	wide: BoardShot,
	own: DesignBox,
	proof: DesignProof
) {
	const { clip, box } = ownCut(own, proof.room, wide.viewport);
	const inside = cropInside(clip, wide.clip);
	if (!inside) await board({ ...wide, clip, roots: [] });
	const shot = pngPixels(await readFile(wide.shot));
	const at = { x: clip.x - wide.clip.x, y: clip.y - wide.clip.y };
	const whole = { ...(inside ? cutPicture(shot, at, clip) : shot), box };
	const [open] = openPlaces(proof).inside;
	const drawn = open ? planSized(whole, proof.picture, open) : whole;
	if (inside || open) await writeFile(wide.shot, pngBytes(drawn));
	return drawn;
}

/**
 * The elements the part's box is measured by where this computer draws it: the roots the plan
 * cut its crop around. None for a part of another artboard than the one the plan measured, nor
 * for a crop of separate places, nor for a part whose own box does not place what it leaves
 * open: those are found by their picture. The page is cut around no element: the `frame` its
 * region is tells only how large this computer draws it, and its picture stays where it was cut.
 */
async function partRoots(proof: DesignProof) {
	const { crop, board, pieces, picture, place, whole } = proof;
	if (board || pieces || !place || !openPlaces(proof).placed) return {};
	const box = { ...picture.box, x: place.x + picture.box.x, y: place.y + picture.box.y };
	const roots = await cropRoots(crop, box).catch(() => undefined);
	if (roots || !whole) return { roots };
	return { frame: await regionRoots(crop, box).catch(() => undefined) };
}

/**
 * The design as this computer renders it now, as a built part is held against it, in the file
 * `raw`: cut to the part's own box here when the plan tells which elements the part is, else
 * where it is most like the crop. With it, what a failed picture is told when the part's frame
 * is drawn at another size here than the plan has it.
 */
async function drawnHere(
	proof: DesignProof,
	board: NonNullable<PartPage['board']>,
	render: RenderRecord,
	place: PicturePlace
) {
	const { picture } = proof;
	const cut = { ...place, width: picture.width, height: picture.height };
	const around = reachAround(cut, render.viewport);
	const raw = proof.shot.replace(/\.built\.png$/, '.design.png');
	const { roots, frame } = await partRoots(proof);
	const wide = { ...render, clip: around.clip, shot: raw, roots: roots ?? frame };
	const here = await board(wide);
	const own = roots ? here : undefined;
	const now = own
		? await ownRender(board, wide, own, proof)
		: await renderedHere(proof, raw, around.at);
	const brought = own && openPlaces(proof).inside.length ? 'open' : 'here';
	return { now, raw, gap: frameGapNote(picture.box, here, own ? brought : 'plan') };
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
 * it cut the crop. A frame this computer draws at another size than the plan has it is named,
 * for a picture that fails.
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
	const { now, raw, gap } = await drawnHere(proof, board, render, place);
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
	return { picture: now, shot, note, gap };
}

/**
 * The design a built part is held against: this computer's render of it when the stored crop
 * differs from that, which is noted, else the crop itself. With it, what a failed picture is
 * told of a frame this computer draws at another size than the plan has it.
 */
export async function heldDesign(
	proof: DesignProof,
	page: PartPage | undefined,
	report: Pick<PartReport, 'screenshots' | 'notes'>
): Promise<{ design: DesignProof; gap?: string }> {
	const drift = await designDrift(proof, page, report).catch(() => undefined);
	if (!drift) return { design: proof };
	report.notes.push(drift.note);
	return { design: { ...proof, crop: drift.shot, picture: drift.picture }, gap: drift.gap };
}
