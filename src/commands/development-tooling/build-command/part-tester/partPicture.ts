// @harness-uid u_kw7hf3onif
import { readdir, readFile, rename, rm } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import type { DesignBox, PartRows } from '../buildPartRows.types';
import { ownBorder } from './partPictureBorder';
import { lightFile } from '../designSizes';
import { designDrift } from './partPictureBoard';
import { picturePalette } from './partPicturePalette';
import { placesNotes, proofPieces } from './partPicturePieces';
import type { ColourToken } from './partStyle.types';
import { pictureFailures } from './partPictureChecks';
import { standaloneFill } from './partOwnFill';
import { comparePictures } from './pictureDifference';
import { ownPicture } from './pictureFacts';
import { innerMeasure } from './pictureInner';
import { backdropColour } from './pictureFrame';
import { maskSlot, shellOf } from './partShell';
import { planSections } from './partSections';
import { sectionsMeasure } from './partSectionScore';
import { slotMasks } from './partSlotFill';
import { pngPixels } from './pngPixels';
import type { CropCut, DesignProof, PartPicture, Picture, ProofShot } from './partPicture.types';
import type { PartJudgeInput, PartPage, PartReport, RowFailure } from './partTester.types';

const check = 'picture' as const;
const firstLine = (error: unknown) =>
	(error instanceof Error ? error.message : String(error)).split('\n')[0];

/** How the failed check of a part without a design picture starts: reports find it by this. */
export const unpicturedSeen = 'no design picture to prove this part against';
const unpictured =
	'a design picture of this part, its crop in the plan folder, to prove the built part against; without one that is a plan/contract defect the worker cannot fix: re-plan the page';

/**
 * Pure: the design crop a part is held against, in the plan folder. The one the build fixed in
 * the rows must be there; a part tried by hand is held against the crop named as its stem.
 */
export const askedCrop = (folder: string, rows: PartRows, stem: string) => ({
	crop: join(folder, rows.picture ?? `${stem}.png`),
	must: Boolean(rows.picture),
	...(rows.unpictured ? { none: rows.unpictured } : {})
});

/** Pure: what a person trying a part is told when no crop was there to judge its picture. */
export const unjudgedPicture = (
	report: PartReport,
	asked: NonNullable<PartJudgeInput['picture']>
) =>
	report.picture || asked.must || asked.none
		? []
		: [`note: picture not judged: no design crop ${basename(asked.crop)} beside the rows.`];

/** Where the plan cut the crop from its artboard, as its `run.json` records; none when untold. */
export async function cropPlace(crop: string): Promise<{ x: number; y: number } | undefined> {
	try {
		const run = JSON.parse(await readFile(join(dirname(crop), 'run.json'), 'utf8')) as {
			crops?: CropCut[];
			result?: { pictures?: CropCut[] };
		};
		const cuts = run.crops ?? run.result?.pictures ?? [];
		// A dark crop is cut where its light twin is.
		return cuts.find((cut) => cut.file === lightFile(basename(crop)));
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

/** True when the part must paint its own background rather than showing the page behind it. */
const needsOwnFill = ({ layout, rows }: PartJudgeInput) =>
	Boolean(layout ?? rows.style?.background);

/**
 * The design crop of the part, read before the part is rendered: its pixels, where the part
 * lies in it and the colour around the part. A part the build fixed no picture for, or whose
 * fixed crop cannot be read, fails: unproven, it never passes. Only a part tried by hand on
 * rows that say nothing of pictures goes unjudged when no crop lies beside them.
 */
export async function readDesignProof(
	input: PartJudgeInput,
	report: PartReport,
	viewport: string
): Promise<DesignProof | undefined> {
	const { picture: asked, rows, out, stem, layout } = input;
	if (!asked) return undefined;
	const name = basename(asked.crop);
	const fail = (row: string, why: string) =>
		void report.failures.push({
			...{ row, check, viewport, expected: unpictured },
			seen: `${unpicturedSeen}: ${why}`
		});
	if (asked.none) return fail(rows.part, asked.none);
	try {
		const picture = pngPixels(await readFile(asked.crop));
		const place = await cropPlace(asked.crop);
		const box = boxInCrop(picture, rows.box ?? rows.region, place);
		const part: PartPicture = { ...picture, box };
		const [right, bottom] = [box.x + box.width, box.y + box.height];
		const room: DesignProof['room'] = [
			box.x,
			box.y,
			picture.width - right,
			picture.height - bottom
		];
		const backdrop = backdropColour(part, rows.style);
		const shot = join(out, `${stem}.built.png`);
		// A layout with a slot: its own region is pictured, and a slot inside it is left out.
		const { own, mask } = shellOf({ rows, layout }) ?? {};
		// A crop cut at separate places of the artboard the plan measured: where its pieces lie.
		const pieces = await proofPieces(asked.crop, place, { ...rows, viewport: input.viewport });
		const proof = {
			...{ crop: asked.crop, picture: part, room, shot, whole: !rows.box, own, mask },
			...{ board: rows.board, mustFill: needsOwnFill(input), inner: rows.inner, pieces },
			slots: slotMasks(rows.slots, rows.box),
			sections: planSections(rows, box),
			border: rows.style?.border
		};
		return { ...proof, ...(place ? { place } : {}), ...(backdrop ? { backdrop } : {}) };
	} catch (error) {
		if (asked.must) fail(name, `${name}: ${firstLine(error)}`);
		return undefined;
	}
}

/** What the browser is asked for beside the example look: the built part with the same room. */
export const proofShot = ({ shot, room, backdrop, whole, own }: DesignProof): ProofShot => ({
	...{ shot, room, whole, own },
	...(backdrop ? { backdrop: `rgb(${backdrop.join(',')})` } : {})
});

/**
 * The built picture the browser saved, with the part's box kept inside it. The page has no
 * box of its own: it is held against the design at the same region of the viewport.
 */
async function builtPicture(proof: DesignProof): Promise<PartPicture | undefined> {
	const bytes = proof.seen && (await readFile(proof.shot).catch(() => undefined));
	if (!bytes || !proof.seen) return undefined;
	const picture = pngPixels(bytes);
	const { x, y, ...asked } = proof.whole ? proof.picture.box : proof.seen;
	const width = Math.min(asked.width, picture.width - x);
	const height = Math.min(asked.height, picture.height - y);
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
 * the built picture is kept beside it, named with its real size. First the crop itself is held
 * against the plan's saved artboard as this computer renders it: when it differs, as a crop cut
 * where other fonts draw it does, the built part is held against that render instead and the
 * difference is noted, so it is never blamed for the host. The page is held against the
 * artboard inside the region its rows lie in, and nothing around that region is judged.
 */
export async function judgePicture(
	proof: DesignProof | undefined,
	report: PartReport,
	{ viewport, page, colours = [] }: { viewport: string; page?: PartPage; colours?: ColourToken[] }
): Promise<RowFailure[]> {
	if (!proof) return [];
	const row = { row: basename(proof.crop), check, viewport };
	const built = await builtPicture(proof).catch(() => undefined);
	if (!built) {
		const expected = 'a picture of the built part to hold against the design crop';
		return [{ ...row, expected, seen: 'the part draws nothing to picture' }];
	}
	const sized = await keepBuilt(proof.shot, built);
	report.screenshots.push(sized);
	const drift = await designDrift(proof, page, report).catch(() => undefined);
	if (drift) report.notes.push(drift.note);
	const design = drift ? { ...proof, crop: drift.shot, picture: drift.picture } : proof;
	const [wanted, seen] = design.whole
		? [ownPicture(design.picture), ownPicture(built)]
		: [design.mask, ...(design.slots ?? [])].reduce<PartPicture[]>(
				(pictures, mask) => maskSlot(mask, pictures),
				[design.picture, built]
			);
	if (design.sections) report.sections = sectionsMeasure(wanted, seen, design.sections);
	const measure = comparePictures(picturePalette(wanted, colours), seen);
	const inner = innerMeasure(design.inner, seen, measure.seen);
	const own = ownBorder(measure.design, design.border);
	report.picture = {
		...{ crop: design.crop, built: sized, box: design.picture.box },
		...measure,
		...inner,
		design: own
	};
	const failures = pictureFailures(report.picture, row.row, viewport);
	report.notes.push(...placesNotes(failures.length, row.row, proof.pieces));
	if (failures.some((failure) => failure.expected.startsWith('background '))) return failures;
	return [...failures, ...(await standaloneFill(design, own, row.row, viewport))];
}
