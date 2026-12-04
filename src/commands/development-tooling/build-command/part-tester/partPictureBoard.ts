// @harness-uid u_kw7hf3onif
import { readFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { pictureFailures } from './partPictureChecks';
import { maskSlot } from './partShell';
import { comparePictures } from './pictureDifference';
import { pngPixels } from './pngPixels';
import type { DesignProof, RenderRecord } from './partPicture.types';
import type { PartPage, PartReport, RowFailure } from './partTester.types';

/** How the failed check of a crop this computer draws otherwise starts: reports find it by this. */
export const driftSeen =
	'the design crop does not match how this computer renders the design (fonts differ?)';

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
 * Before a built part is blamed: the saved crop against the same region of the plan's saved
 * artboard as this computer renders it now, in the browser that is already open. A crop cut on
 * a computer with other fonts differs from it, and no part built here could match that crop:
 * the failure is the plan's or the host's, not the part's. Nothing when they agree, and
 * nothing when the plan saved no artboard or did not record where it cut the crop.
 */
export async function designDrift(
	proof: DesignProof,
	page: PartPage | undefined,
	report: Pick<PartReport, 'screenshots'>
): Promise<Pick<RowFailure, 'expected' | 'seen'> | undefined> {
	const { picture, place, crop } = proof;
	const render = place && page?.board ? await planRender(dirname(crop), proof.board) : undefined;
	if (!render || !place || !page?.board) return undefined;
	const size = `${picture.width}x${picture.height}`;
	const shot = proof.shot.replace(/\.built\.png$/, `.design-${size}.png`);
	await page.board({
		...render,
		clip: { ...place, width: picture.width, height: picture.height },
		shot
	});
	report.screenshots.push(shot);
	const now = { ...pngPixels(await readFile(shot)), box: picture.box };
	const [wanted, fresh] = maskSlot(proof.mask, [picture, now]);
	const measure = { crop, built: shot, ...comparePictures(wanted, fresh) };
	const [first] = pictureFailures(measure, basename(crop), '');
	if (!first) return undefined;
	const view = `${render.viewport.width}x${render.viewport.height}`;
	return {
		expected: `the design crop ${basename(crop)} as this computer renders the plan's saved artboard at ${view}; when it is not, that is a plan/host defect the worker cannot fix: re-plan the page on this computer`,
		seen: `${driftSeen}: the crop has ${first.expected}; rendered here: ${first.seen}`
	};
}
