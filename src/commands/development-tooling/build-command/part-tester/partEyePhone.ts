// @harness-uid u_kw7hf3onif
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { ContractRow, DesignBox, PartRows } from '../buildPartRows.types';
import { isDarkFile, type ThemeName } from '../designSizes';
import { offPictureRows } from './partEyeKinds';
import type { Picture } from './partPicture.types';
import type { PartReport } from './partTester.types';
import { pngBytes } from './pngBytes';
import { pngPixels } from './pngPixels';

/** The room a phone crop keeps around what it shows, as a plan crop keeps some. */
const room = 8;
/** How far a channel may stray from the page ground and still be ground, not ink. */
const ground = 24;

type Size = { width: number; height: number };

/** The phone pair of a part, as the eye review reads it. */
export interface PhonePairFiles {
	design: string;
	built: string;
}

/** What a part's phone pair is cut from: its plan's phone artboard and its phone render. */
export interface PhoneSource {
	/** The plan folder the fixed rows lie in, beside the artboards it pictured. */
	plan: string;
	/** The part's fixed rows, with what the phone artboard shows of it. */
	rows: PartRows;
	/** The tester's renders of the part; the phone render is one of them. */
	screenshots: string[];
	into: PhonePairFiles;
	/** The theme the rows and renders are of; light unless told. */
	theme?: ThemeName;
}

/** Where the tester keeps a part's phone pair, beside its other pictures. */
export const phonePairFiles = (out: string, stem: string): PhonePairFiles => ({
	design: join(out, `${stem}.eye-phone-design.png`),
	built: join(out, `${stem}.eye-phone-built.png`)
});

/** Pure: a box grown by the room on each side and kept inside a picture of this size. */
function roomy([left, top, right, bottom]: number[], size: Size): DesignBox {
	const [x, y] = [Math.max(0, left - room), Math.max(0, top - room)];
	const [far, low] = [Math.min(size.width, right + room), Math.min(size.height, bottom + room)];
	return { x, y, width: far - x, height: low - y };
}

/**
 * Pure: where the phone artboard draws a part: the box around its phone rows, with room. A row
 * that fills the whole artboard is the page or dialog around every row, not the part's own (a
 * dialog shares its title's id): it is left out. None when nothing else is left.
 */
export function phoneCropBox(rows: ContractRow[], view: Size): DesignBox | undefined {
	const fills = ({ box }: ContractRow) => box.width >= view.width && box.height >= view.height;
	const own = rows.filter((row) => !fills(row)).map((row) => row.box);
	if (!own.length) return undefined;
	const left = Math.min(...own.map((box) => box.x));
	const top = Math.min(...own.map((box) => box.y));
	const right = Math.max(...own.map((box) => box.x + box.width));
	const bottom = Math.max(...own.map((box) => box.y + box.height));
	return roomy([left, top, right, bottom].map(Math.round), view);
}

/**
 * Pure: where a render draws anything: the box around every pixel that is not the page ground
 * (the colour of its top left corner), with room. None for a blank render.
 */
export function inkBox(picture: Picture): DesignBox | undefined {
	const { width, height, data } = picture;
	const corner = [data[0], data[1], data[2]];
	const isGround = (at: number) =>
		corner.every((value, channel) => Math.abs(data[at + channel] - value) <= ground);
	let [left, top, right, bottom] = [width, height, -1, -1];
	for (let y = 0; y < height; y++)
		for (let x = 0; x < width; x++) {
			if (isGround((y * width + x) * 4)) continue;
			[left, top] = [Math.min(left, x), Math.min(top, y)];
			[right, bottom] = [Math.max(right, x), Math.max(bottom, y)];
		}
	return right < 0 ? undefined : roomy([left, top, right + 1, bottom + 1], picture);
}

/** Pure: one box of a picture, as a PNG. */
function cut(picture: Picture, box: DesignBox): Buffer {
	const data = new Uint8Array(box.width * box.height * 4);
	for (let y = 0; y < box.height; y++) {
		const from = ((box.y + y) * picture.width + box.x) * 4;
		data.set(picture.data.subarray(from, from + box.width * 4), y * box.width * 4);
	}
	return pngBytes({ width: box.width, height: box.height, data });
}

/** The plan's phone artboard: the last one pictured at the size the phone facts declare. */
async function phoneArtboard(
	plan: string,
	view: Size,
	theme: ThemeName
): Promise<Picture | undefined> {
	const names = await readdir(plan).catch(() => [] as string[]);
	const numbered = names.flatMap((name) => {
		const at = /^artboard-(\d+)(?:\.dark)?\.png$/.exec(name)?.[1];
		const asked = isDarkFile(name) === (theme === 'dark');
		return at === undefined || !asked ? [] : [{ name, at: Number(at) }];
	});
	for (const { name } of numbered.sort((one, other) => other.at - one.at)) {
		const picture = pngPixels(await readFile(join(plan, name)));
		if (picture.width === view.width && picture.height === view.height) return picture;
	}
	return undefined;
}

/**
 * The phone pair of a part, written for the eye review: the phone artboard cut where it draws
 * the part's phone rows, beside the tester's phone render cut where it draws anything. Rows
 * measured at the phone size are in neither desktop picture; these show them. None when the
 * part has no phone facts, no phone render was taken or the plan holds no phone artboard.
 */
export async function capturePhonePair(source: PhoneSource): Promise<PhonePairFiles | undefined> {
	const facts = source.rows.phone;
	if (!facts) return undefined;
	const view = { width: facts.width, height: facts.height };
	const shot = source.screenshots.find((path) =>
		path.endsWith(`.phone-${view.width}x${view.height}.png`)
	);
	const where = phoneCropBox(facts.rows, view);
	if (!shot || !where) return undefined;
	const artboard = await phoneArtboard(source.plan, view, source.theme ?? 'light');
	const render = await readFile(shot).then(pngPixels, () => undefined);
	const ink = render && inkBox(render);
	if (!artboard || !render || !ink) return undefined;
	await writeFile(source.into.design, cut(artboard, where));
	await writeFile(source.into.built, cut(render, ink));
	return source.into;
}

/**
 * The phone pair the eye tier is given for a tier-1 fail, as a port: captured only when the
 * fail holds rows measured at the phone size; a pair that cannot be captured leaves none, and
 * those rows stay unexcused.
 */
export async function eyePhonePort(
	report: PartReport,
	source: Omit<PhoneSource, 'screenshots'>
): Promise<{ phone?: PhonePairFiles }> {
	if (!offPictureRows(report).length) return {};
	const screenshots = report.screenshots;
	const phone = await capturePhonePair({ ...source, screenshots }).catch(() => undefined);
	return phone ? { phone } : {};
}
