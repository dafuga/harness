// @harness-uid u_kw7hf3onif
import { readdir, readFile, rename, rm } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import type { DesignBox, PartRows } from '../buildPartRows.types';
import { pictureFailures } from './partPictureChecks';
import { pictureDifference } from './pictureDifference';
import { pictureFacts } from './pictureFacts';
import { outsideColour } from './pictureFrame';
import { pngPixels } from './pngPixels';
import type { CropCut, DesignProof, PartPicture, Picture, ProofShot } from './partPicture.types';
import type { PartJudgeInput, PartReport, RowFailure } from './partTester.types';

const check = 'picture' as const;
const firstLine = (error: unknown) =>
	(error instanceof Error ? error.message : String(error)).split('\n')[0];

/**
 * Pure: the design crop a part is held against, in the plan folder. The one the build fixed in
 * the rows must be there; a part tried by hand is held against the crop named as its stem.
 */
export const askedCrop = (folder: string, rows: PartRows, stem: string) => ({
	crop: join(folder, rows.picture ?? `${stem}.png`),
	must: Boolean(rows.picture)
});

/** Pure: what a person trying a part is told when no crop was there to judge its picture. */
export const unjudgedPicture = (
	report: PartReport,
	asked: NonNullable<PartJudgeInput['picture']>
) =>
	report.picture || asked.must
		? []
		: [`note: picture not judged: no design crop ${basename(asked.crop)} beside the rows.`];

/** Where the plan cut the crop from its artboard, as its `run.json` records; none when untold. */
async function cropPlace(crop: string): Promise<{ x: number; y: number } | undefined> {
	try {
		const run = JSON.parse(await readFile(join(dirname(crop), 'run.json'), 'utf8')) as {
			crops?: CropCut[];
			result?: { pictures?: CropCut[] };
		};
		const cuts = run.crops ?? run.result?.pictures ?? [];
		return cuts.find((cut) => cut.file === basename(crop));
	} catch {
		return undefined;
	}
}

/**
 * Pure: the part's own box inside its crop. The plan cuts a crop with some room around the
 * part; a crop whose place is not recorded has the part in its middle, and a part without a
 * box of its own, the page, is the whole picture.
 */
export function boxInCrop(
	picture: Picture,
	box?: DesignBox,
	place?: { x: number; y: number }
): DesignBox {
	const whole = { x: 0, y: 0, width: picture.width, height: picture.height };
	if (!box || box.width > picture.width || box.height > picture.height) return whole;
	const middle = {
		x: Math.floor((picture.width - box.width) / 2),
		y: Math.floor((picture.height - box.height) / 2)
	};
	const told = place && { x: box.x - place.x, y: box.y - place.y };
	const fits =
		told &&
		told.x >= 0 &&
		told.y >= 0 &&
		told.x + box.width <= picture.width &&
		told.y + box.height <= picture.height;
	return { ...(fits ? told : middle), width: box.width, height: box.height };
}

/**
 * The design crop of the part, read before the part is rendered: its pixels, where the part
 * lies in it and the colour around the part. A crop the fixed rows name must be there; without
 * one, a part tried by hand is not judged on its picture.
 */
export async function readDesignProof(
	{ picture: asked, rows, out, stem }: PartJudgeInput,
	report: PartReport,
	viewport: string
): Promise<DesignProof | undefined> {
	if (!asked) return undefined;
	const name = basename(asked.crop);
	try {
		const picture = pngPixels(await readFile(asked.crop));
		const box = boxInCrop(picture, rows.box, await cropPlace(asked.crop));
		const part: PartPicture = { ...picture, box };
		const room: DesignProof['room'] = [
			...[box.x, box.y],
			...[picture.width - box.x - box.width, picture.height - box.y - box.height]
		] as DesignProof['room'];
		const backdrop = outsideColour(part);
		const shot = join(out, `${stem}.built.png`);
		const proof = { crop: asked.crop, picture: part, room, shot, whole: !rows.box };
		return { ...proof, ...(backdrop ? { backdrop } : {}) };
	} catch (error) {
		// By hand a part is tried with whatever crop lies beside the rows: none is no failure.
		if (!asked.must) return undefined;
		const expected = `the design crop ${name} beside the fixed rows, readable`;
		report.failures.push({ row: name, check, viewport, expected, seen: firstLine(error) });
		return undefined;
	}
}

/** What the browser is asked for beside the example look: the built part with the same room. */
export const proofShot = ({ shot, room, backdrop, whole }: DesignProof): ProofShot => ({
	...{ shot, room, whole },
	...(backdrop ? { backdrop: `rgb(${backdrop.join(',')})` } : {})
});

/** The built picture the browser saved, with the part's box kept inside it. */
async function builtPicture(proof: DesignProof): Promise<PartPicture | undefined> {
	const bytes = proof.seen && (await readFile(proof.shot).catch(() => undefined));
	if (!bytes || !proof.seen) return undefined;
	const picture = pngPixels(bytes);
	const { x, y } = proof.seen;
	const width = Math.min(proof.seen.width, picture.width - x);
	const height = Math.min(proof.seen.height, picture.height - y);
	return width > 0 && height > 0 ? { ...picture, box: { x, y, width, height } } : undefined;
}

/** Keep the built picture under its real size; one an earlier round left at another size goes. */
async function keepBuilt(shot: string, { width, height }: Picture): Promise<string> {
	const stem = basename(shot).replace(/\.png$/, '-');
	const old = (await readdir(dirname(shot))).filter((name) => name.startsWith(stem));
	await Promise.all(old.map((name) => rm(join(dirname(shot), name), { force: true })));
	const sized = shot.replace(/\.png$/, `-${width}x${height}.png`);
	await rename(shot, sized);
	return sized;
}

/**
 * The picture proof: the built part, pictured alone on the colour its crop shows around it and
 * with the same room, against the design crop. The measurements of both go into the report and
 * the built picture is kept beside it, named with its real size. A part without a design crop
 * to hold it against is not judged here.
 */
export async function judgePicture(
	proof: DesignProof | undefined,
	report: PartReport,
	viewport: string
): Promise<RowFailure[]> {
	if (!proof) return [];
	const row = basename(proof.crop);
	const built = await builtPicture(proof).catch(() => undefined);
	if (!built) {
		const expected = 'a picture of the built part to hold against the design crop';
		return [{ row, check, viewport, expected, seen: 'the part draws nothing to picture' }];
	}
	const sized = await keepBuilt(proof.shot, built);
	report.screenshots.push(sized);
	const [design, seen] = [pictureFacts(proof.picture), pictureFacts(built)];
	const grounds = { design: design.background, built: seen.background };
	report.picture = {
		...{ crop: proof.crop, built: sized, design, seen },
		...pictureDifference(proof.picture, built, grounds)
	};
	return pictureFailures(report.picture, row, viewport);
}
