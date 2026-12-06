import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type {
	DesignBox,
	PartSlot
} from '../../../src/commands/development-tooling/build-command/buildPartRows.types';
import type {
	EyePair,
	EyeReviewer
} from '../../../src/commands/development-tooling/build-command/part-tester/partEyeReview.types';
import type {
	Picture,
	Rgb
} from '../../../src/commands/development-tooling/build-command/part-tester/partPicture.types';
import type { PartReport } from '../../../src/commands/development-tooling/build-command/part-tester/partTester.types';
import { pngPixels } from '../../../src/commands/development-tooling/build-command/part-tester/pngPixels';
import { failed, real, tierOne, tooStrict } from './partEyeFixture';
import { dab, flat, png, rounded, tones } from './partPictureDraw';

/*
 * The Members page sidebar (item 4gb3aq) cut down: a sidebar 60px wide beside its page-content
 * slot on a 200x80 artboard. The plan draws a stand-in into the slot of the design crop and the
 * tester another into the built picture; neither is the part's own.
 */
export const side: DesignBox = { x: 0, y: 0, width: 60, height: 80 };
export const slot: DesignBox = { x: 60, y: 0, width: 140, height: 80 };

/*
 * A container card 160x100 on the artboard with two plan slots: a toolbar slot and a body slot.
 * The design crop shows the real child parts inside them; the built picture shows dashed
 * placeholders. Both pictures may carry room around the part.
 */
export const card: DesignBox = { x: 20, y: 30, width: 160, height: 100 };
export const cardRoom = {
	origin: { x: 10, y: 12 },
	size: [card.width + 20, card.height + 24],
	box: { x: 10, y: 12, width: card.width, height: card.height }
};
export const cardSlots: PartSlot[] = [
	{ part: 'Card toolbar', prop: 'toolbar', box: { x: 30, y: 40, width: 140, height: 24 } },
	{ part: 'Card body', prop: 'body', box: { x: 30, y: 74, width: 140, height: 46 } }
];

interface Drawn {
	/** The colour of the part's own mark, outside the slot. */
	mark?: Rgb;
	/** The ground and the label of the stand-in drawn into the slot. */
	ground?: Rgb;
	label?: number[];
	/** Where the slot lies in the picture, and the picture's size. */
	at?: DesignBox;
	size?: number[];
}

/** A picture as the PNG a browser writes: RGBA, 8 bits a channel. */
export const encoded = ({ width, height, data }: Picture) =>
	png(
		width,
		6,
		Array.from({ length: height }, (_, y) => [
			0,
			...data.subarray(y * width * 4, (y + 1) * width * 4)
		])
	);

/** The shell pictured: its own region with a mark, and a stand-in drawn into its slot. */
export function shellPicture({
	mark = tones.soft,
	ground = tones.white,
	label = [60, 20],
	at = slot,
	size = [200, 80]
}: Drawn = {}): Buffer {
	const picture = flat(size[0], size[1], tones.page);
	dab(picture, ground, rounded(at.x, at.y, [at.width, at.height], 0));
	dab(picture, tones.ink, rounded(at.x + 10, at.y + 10, label, 0));
	dab(picture, mark, rounded(4, 4, [6, 6], 0));
	return encoded(picture);
}

/** The design crop as the plan draws its slot, and the built picture as the tester draws its own. */
export const designed = () => shellPicture();
export const built = (more: Drawn = {}) =>
	shellPicture({ ground: tones.soft, label: [30, 8], ...more });

/** The tier-1 fail of the sidebar: one look row, its slot seen where the design has it. */
export const shellReport = (more: Partial<PartReport> = {}): PartReport => ({
	...tierOne([failed('look', 'e3')]),
	part: 'Sidebar',
	shell: { name: 'page-content', box: slot, from: 'plan', seen: slot },
	advisory: { design: side, built: side },
	...more
});

/** A container pictured with one or more slots inside it, optionally with room around the part. */
export function containerPicture({
	mark = tones.soft,
	ground = tones.white,
	label = [60, 12],
	slots = cardSlots,
	origin = { x: 0, y: 0 },
	size = [card.width, card.height]
}: {
	mark?: Rgb;
	ground?: Rgb;
	label?: number[];
	slots?: PartSlot[];
	origin?: { x: number; y: number };
	size?: number[];
} = {}): Buffer {
	const picture = flat(size[0], size[1], tones.page);
	for (const item of slots) {
		const x = origin.x + (item.box.x - card.x);
		const y = origin.y + (item.box.y - card.y);
		dab(picture, ground, rounded(x, y, [item.box.width, item.box.height], 0));
		dab(picture, tones.ink, rounded(x + 6, y + 4, label, 0));
	}
	dab(picture, mark, rounded(origin.x + 2, origin.y + 2, [6, 6], 0));
	return encoded(picture);
}

/** Design crop and built picture pair for a container with plan slots. */
export const containerPair = (
	slots: PartSlot[] = [cardSlots[1]],
	more: { origin?: { x: number; y: number }; size?: number[]; mark?: Rgb } = {}
): Buffer[] => [
	containerPicture({ slots, origin: more.origin, size: more.size }),
	containerPicture({ slots, ...more, ground: tones.soft, label: [24, 6] })
];

/** The tier-1 fail of a container part with plan slots. */
export const containerReport = (more: Partial<PartReport> = {}): PartReport => ({
	...tierOne([failed('look', 'e3')]),
	part: 'ContainerCard',
	advisory: { design: card, built: card },
	slots: [cardSlots[1]],
	...more
});

/** A report's picture pair written into a folder: these two pictures, keeping any picture box. */
export async function shellPictured(
	folder: string,
	report: PartReport,
	pair: Buffer[],
	box?: DesignBox
) {
	await mkdir(folder, { recursive: true });
	const [crop, shot] = [join(folder, 'layout-0.png'), join(folder, 'layout-0.built-200x80.png')];
	await writeFile(crop, pair[0]);
	await writeFile(shot, pair[1]);
	report.picture = { crop, built: shot, ...(box ? { box } : {}) } as PartReport['picture'];
	return report;
}

/**
 * A fake reviewer that looks: REAL when the two pictures it is shown differ in any pixel, TOO
 * STRICT when they are the same picture. No model is called.
 */
export function looking(more: Partial<EyeReviewer> = {}) {
	const calls: EyePair[] = [];
	const reviewer: EyeReviewer = {
		...{ model: 'claude-sonnet-5-5', effort: 'high' },
		...more,
		review: async (pair) => {
			calls.push(pair);
			const [one, other] = [pngPixels(pair.design), pngPixels(pair.built)];
			const same = one.width === other.width && Buffer.compare(one.data, other.data) === 0;
			return { data: same ? tooStrict : real(), costUsd: 0.01 };
		}
	};
	return { reviewer, calls };
}

/** The colour of one pixel of a PNG. */
export function pixel(bytes: Buffer, x: number, y: number): number[] {
	const picture = pngPixels(bytes);
	return [...picture.data.subarray((y * picture.width + x) * 4, (y * picture.width + x) * 4 + 3)];
}
