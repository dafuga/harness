import { cp, readFile, rm, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { expect } from 'vitest';
import { checkDesignPlan } from '../../src/commands/development-tooling/build-command/checkDesignPlan';
import type { Moved, Rect } from './build-plan-clipped-checks.types';
import type { Saved } from './build-plan-instance-checks.types';
import { createTempDirectory } from './temporary';
import { checkDuplicateCrops } from './build-plan-duplicate-checks';

const rect = ([x, y, width, height]: number[]): Rect => ({ x, y, width, height });
/**
 * The parts of the schedule strip: the box of the picked element on the board, and the picture cut
 * for it. Each keeps four pixels of the free space around it, and less where a neighbour is nearer:
 * three on the left of the chip, where the chip beside it begins, and two under the row.
 */
const parts = [
	{ name: 'Filter chip', element: [51, 432, 64, 16], picture: [48, 428, 71, 24] },
	{ name: 'Day label', element: [138, 432, 60, 12], picture: [134, 428, 68, 20] },
	{ name: 'Recurrence badge', element: [228, 432, 44, 14], picture: [224, 428, 52, 22] },
	{ name: 'Paused badge', element: [308, 432, 48, 14], picture: [304, 428, 56, 22] },
	{ name: 'Commit row', element: [16, 460, 112, 12], picture: [12, 456, 120, 18] }
];
const cuts = (name: string, what: string) =>
	new RegExp(name + ' is clipped: its picture cuts through ' + what);
/** The refusal of a picture that cuts through everything it shows. */
const cutsAll = (name: string, what: string) =>
	cuts(name + ' holds nothing of the design whole, and', what);
const neighbour = 'shows part of a neighbour: its picture cuts through ';
const nothing = ' holds nothing of the design whole: its picture is ';
/**
 * Pictures moved off their part, as a planner that guessed pixel boxes drew them, and why each is
 * refused: the shapes of the two rejected plans, shared parts and page sections alike.
 */
const faults: (Moved & { refusal: RegExp })[] = [
	// Three more pixels on the left take in a sliver of the chip beside it.
	{
		name: 'Filter chip',
		by: { x: -3, width: 3 },
		refusal: new RegExp('Filter chip ' + neighbour + 'button: All at its left edge\\.')
	},
	// Twelve pixels short on the right, it cuts through the chip and the count pill inside it.
	{
		name: 'Filter chip',
		by: { width: -12 },
		refusal: cuts('Filter chip', 'button: Routines at its right edge; span: 5 at its right edge\\.')
	},
	// Set between the two chips, it shows half of each.
	{
		name: 'Filter chip',
		by: { x: -22, width: -24 },
		refusal: cuts(
			'Filter chip',
			'button: Routines at its right edge.*, and ' + neighbour + 'button: All at its left edge'
		)
	},
	// Starting seven pixels late, it cuts into the first letter of the label.
	{
		name: 'Day label',
		by: { x: 7, width: -7 },
		refusal: cutsAll('Day label', 'h6: TOMORROW at its left edge\\.')
	},
	// Lying inside the line of text, it holds no letter row whole.
	{
		name: 'Day label',
		by: { x: 10, y: 6, width: -20, height: -12 },
		refusal: new RegExp('Day label' + nothing + 'only a piece of h6: TOMORROW\\.')
	},
	// Six pixels wider, it holds the whole label and cuts through nothing, but is not the label's own box.
	{
		name: 'Day label',
		by: { width: 6 },
		refusal:
			/Day label is not cut at its own box: its picture is 74 by 20 at 134,428, its elements with their free space are 68 by 20 at 134,428\./
	},
	// Starting twelve pixels late, it halves the icon of the badge.
	{
		name: 'Recurrence badge',
		by: { x: 12, width: -12 },
		refusal: cutsAll('Recurrence badge', 'span: Daily at its left edge; .*svg at its left edge\\.')
	},
	// Set eight pixels too low, it cuts off the top of the pill and shows a band of background under it.
	{
		name: 'Paused badge',
		by: { y: 8 },
		refusal: cutsAll('Paused badge', 'span: Paused at its top edge')
	},
	// Set on a bare spot of the board, it is empty.
	{
		name: 'Paused badge',
		by: { x: 36, y: 34 },
		refusal: new RegExp('Paused badge' + nothing + 'blank\\.')
	},
	// Starting seven pixels low, it cuts off the top of the row.
	{
		name: 'Commit row',
		by: { y: 7, height: -7 },
		refusal: cutsAll('Commit row', 'p: a1b2c3 Fix the list at its top edge\\.')
	},
	// Six pixels taller, it takes in half of the next row.
	{
		name: 'Commit row',
		by: { height: 6 },
		refusal: new RegExp('Commit row ' + neighbour + 'p: d4e5f6 Add a field at its bottom edge\\.')
	},
	// A page section pictured where the next one lies shows that one whole: nothing in it reads as its own name.
	{
		name: 'First panel',
		by: { y: 12 },
		refusal:
			/First panel shows other content: nothing reading "First panel" lies whole in its picture\./
	},
	// A page section set four pixels low cuts its first note in half.
	{
		name: 'Note list',
		by: { y: 4 },
		refusal: cuts('Note list', 'ul: Note list at its top edge; li: N1 at its top edge\\.')
	}
];
/** The saved plan with one picture moved and its file restated at the new size, so that only its place can be refused. */
async function moved(run: string, copy: string, { plan, table, visual }: Saved, change: Moved) {
	const at = visual.findIndex((v) => v.name === change.name);
	const pictures = plan.pictures.map((p) => ({ ...p }));
	const picture = pictures[at];
	for (const side of ['x', 'y', 'width', 'height'] as const) picture[side] += change.by[side] ?? 0;
	const bytes = Buffer.from(await readFile(join(run, picture.file)));
	bytes.writeUInt32BE(picture.width, 16);
	bytes.writeUInt32BE(picture.height, 20);
	picture.sha256 = createHash('sha256').update(bytes).digest('hex');
	await writeFile(join(copy, picture.file), bytes);
	const restated = visual.map((v, i) => (i === at ? { ...v, sha256: picture.sha256 } : v));
	return [{ ...plan, pictures }, table, restated] as const;
}
/**
 * A part is pictured as the whole box of its element with the free space around it, and the scripted
 * plan check refuses a finished plan whose picture cuts through the part or holds part of a neighbour.
 */
export async function checkClippedCrops(file: (name: string) => string) {
	const read = async (name: string) => JSON.parse(await readFile(file(name), 'utf8'));
	const table = (await readFile(file('plan.txt'), 'utf8')).slice(0, -1);
	const saved: Saved = {
		plan: (await read('run.json')).result,
		table,
		visual: (await read('check.json')).visual
	};
	const inventory: string[] = (await read('step-elements-0-1.json')).inputs.prompt.split('\n');
	const elements: { id: string; rect: Rect }[] = await read('elements.json');
	for (const { name, element, picture } of parts) {
		const receipt = saved.visual.find((v) => v.name === name)!;
		const rows = inventory.filter((line) => line.includes('|' + name + '|'));
		const id = rows.at(name === 'Filter chip' ? -1 : 0)!.split('|')[0];
		// The row was first pictured as the day label: the reviewer passed that, the command did not.
		const wrong =
			'unrelated: Commit row shows other content: nothing reading "Commit row" lies whole in its picture.';
		const priorFailures = name === 'Commit row' ? [wrong] : [];
		const verdict = priorFailures.length ? 'fixed' : 'OK';
		expect.soft(receipt).toMatchObject({ verdict, elementIds: [id], priorFailures });
		expect.soft(elements.find((e) => e.id === id)?.rect, name).toEqual(rect(element));
		const cut = saved.plan.pictures.find((p) => p.name === name)!;
		expect.soft([cut.x, cut.y, cut.width, cut.height], name).toEqual(picture);
	}
	const copy = await createTempDirectory('plan-clipped-');
	try {
		await cp(file(''), copy, { recursive: true });
		for (const { refusal, ...change } of faults) {
			const check = checkDesignPlan(copy, ...(await moved(file(''), copy, saved, change)));
			// Every case is judged: an accepted plan is reported and the next one still runs.
			const answer = await check.then(
				() => 'accepted',
				(error: Error) => error.message
			);
			expect.soft(answer, JSON.stringify(change)).toMatch(refusal);
			const at = saved.plan.pictures.find((p) => p.name === change.name)!;
			await writeFile(join(copy, at.file), await readFile(file(at.file)));
		}
	} finally {
		await rm(copy, { recursive: true, force: true });
	}
	await checkDuplicateCrops(file);
}
