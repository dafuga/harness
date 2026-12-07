import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { DesignBox } from '../../../src/commands/development-tooling/build-command/buildPartRows.types';
import { readDesignProof } from '../../../src/commands/development-tooling/build-command/part-tester/partPicture';
import { pngBytes } from '../../../src/commands/development-tooling/build-command/part-tester/pngBytes';
import type {
	BoardShot,
	PartPicture,
	Picture
} from '../../../src/commands/development-tooling/build-command/part-tester/partPicture.types';
import type {
	PartJudgeInput,
	PartPage,
	PartReport
} from '../../../src/commands/development-tooling/build-command/part-tester/partTester.types';
import { dab, flat, rounded, tones } from './partPictureDraw';

/** The size the plan measured the fixture artboard at, and its name as a report gives it. */
export const hereView = { width: 240, height: 440 };
export const hereViewport = `${hereView.width}x${hereView.height}`;

/**
 * A list card as the computer that made the plan drew it, as HubWorkDialog's Work item list is:
 * a round border of radius 10 around ten rows of text. Its crop has four pixels of room.
 */
export const plannedCard = { x: 60, y: 60, width: 120, height: 300 };
const [room, textRows, round] = [4, 10, 10];
const stem = 'main-1';

/** The artboard with the card at a box: its rows of text spread down whatever height it has. */
export function cardBoard(card: DesignBox): Picture {
	const board = flat(hereView.width, hereView.height, tones.page);
	dab(board, tones.line, rounded(card.x, card.y, [card.width, card.height], round));
	const inner = [card.width - 2, card.height - 2];
	dab(board, tones.white, rounded(card.x + 1, card.y + 1, inner, round - 1));
	for (let row = 0; row < textRows; row++) {
		const top = card.y + Math.round(((row + 0.5) * card.height) / textRows) - 3;
		dab(board, tones.ink, rounded(card.x + 12, top, [60, 6], 0));
	}
	return board;
}

/** What a picture shows inside a box. */
export function region(picture: Picture, { x, y, width, height }: DesignBox): Picture {
	const data = new Uint8Array(width * height * 4);
	for (let row = 0; row < height; row++) {
		const from = ((y + row) * picture.width + x) * 4;
		data.set(picture.data.subarray(from, from + width * 4), row * width * 4);
	}
	return { width, height, data };
}

/** The card pictured alone with the room of its crop: the plan's crop, or the part built here. */
export function cardPicture(card: DesignBox): PartPicture {
	const [width, height] = [card.width + 2 * room, card.height + 2 * room];
	const cut = { x: card.x - room, y: card.y - room, width, height };
	const box = { x: room, y: room, width: card.width, height: card.height };
	return { ...region(cardBoard(card), cut), box };
}

/**
 * A plan folder as another computer left it: the card's crop and where it was cut, the element
 * it was cut around with the box that computer measured, and the saved artboard.
 */
async function cardPlan(folder: string) {
	const crop = `${stem}.png`;
	await writeFile(join(folder, crop), pngBytes(cardPicture(plannedCard)));
	const crops = [{ file: crop, x: plannedCard.x - room, y: plannedCard.y - room }];
	const visual = [{ image: crop, elementIds: ['e1'], separate: false }];
	await writeFile(join(folder, 'run.json'), JSON.stringify({ crops, check: { visual } }));
	const named = { id: 'e1', parent: '-', tag: 'div', role: '', label: '', text: '', size: '' };
	const elements = [{ ...named, rect: plannedCard, painted: true, trimmed: false }];
	await writeFile(join(folder, 'elements.json'), JSON.stringify(elements));
	const render = { html: 'artboard-0.html', viewport: hereView };
	await writeFile(join(folder, 'artboard-render.json'), JSON.stringify(render));
	await writeFile(join(folder, render.html), '<!doctype html><p>a list card</p>');
	return join(folder, crop);
}

/**
 * This computer's browser: it draws the card at `card`, whatever the plan measured, pictures the
 * region it is asked for, and gives the box of the card when asked for the element it is.
 */
export const browserHere = (card: DesignBox): PartPage => ({
	async board({ clip, shot, roots }: BoardShot) {
		await writeFile(shot, pngBytes(region(cardBoard(card), clip)));
		return roots?.join() === 'e1' ? card : undefined;
	},
	look: () => Promise.reject(new Error('the drift check looks at no part')),
	close: () => Promise.resolve()
});

/**
 * The proof the tester reads of the planned card before the part renders, with the part as
 * built on this computer already pictured: the card at `built`, with the same room.
 */
export async function cardProof(folder: string, built: DesignBox) {
	const out = join(folder, 'out');
	await mkdir(out, { recursive: true });
	const input = {
		picture: { crop: await cardPlan(folder), must: true },
		rows: { part: 'Work item list', rows: [], box: plannedCard },
		...{ out, stem, viewport: hereView }
	} as unknown as PartJudgeInput;
	const report = { failures: [], notes: [], screenshots: [] } as unknown as PartReport;
	const proof = await readDesignProof(input, report, hereViewport);
	if (!proof) throw new Error(JSON.stringify(report.failures));
	const seen = cardPicture(built);
	await writeFile(proof.shot, pngBytes(seen));
	return { proof: { ...proof, seen: seen.box }, report };
}
