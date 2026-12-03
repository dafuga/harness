import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect } from 'vitest';
import { checkDesignPlan } from '../../src/commands/development-tooling/build-command/checkDesignPlan';

type Check = Parameters<typeof checkDesignPlan>;
type Receipt = Check[3][number] & { elementIds: string[]; separate: boolean };
type Saved = { plan: Check[1]; table: string; visual: Receipt[] };
/** The shared parts the example board draws in several places: how often, and the size of the first one. */
const repeated = [
	{ name: 'Status badge', drawn: 4, size: [30, 12] },
	{ name: 'Section heading', drawn: 3, size: [40, 12] }
];
/**
 * A shared part drawn in several places is pictured by one of them, whatever the picker listed: four like
 * badges scattered over the board, and three different headings stacked with other content between them.
 */
export async function checkSingleInstances(file: (name: string) => string) {
	const read = async (name: string) => JSON.parse(await readFile(file(name), 'utf8'));
	const selection = await read('step-elements-0-1.json');
	const inventory: string[] = selection.inputs.prompt.split('\n');
	const ids = (label: string) =>
		inventory.filter((line) => line.includes('|' + label + '|')).map((line) => line.split('|')[0]);
	const visual: Receipt[] = (await read('check.json')).visual;
	for (const { name, drawn, size } of repeated) {
		const picked = selection.output.items.find((item: { name: string }) => item.name === name);
		// The pretend model lists every place the part is drawn, as separate pieces.
		expect.soft(ids(name)).toHaveLength(drawn);
		expect.soft(picked).toMatchObject({ ids: ids(name), separate: true });
		// The command cuts the first one alone, not one picture stitched from them all.
		const row = visual.find((v) => v.name === name)!;
		expect.soft(row).toMatchObject({ verdict: 'OK', elementIds: [ids(name)[0]], separate: false });
		const png = await readFile(file(row.image));
		expect.soft([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual(size);
	}
	const table = (await readFile(file('plan.txt'), 'utf8')).slice(0, -1);
	const saved = { plan: (await read('run.json')).result, table, visual };
	await checkSpreadRefused(file(''), saved, ids);
	await checkOversizedRefused(file(''), saved);
}
/** The saved plan with one part's receipt listing every place a repeated part is drawn, as separate pieces. */
function spread({ plan, table, visual }: Saved, part: string, ids: string[]) {
	const listed = visual.map((v) =>
		v.name === part ? { ...v, elementIds: ids, separate: true } : v
	);
	return [plan, table, listed] as const;
}
/** The scripted plan check refuses a shared part cut from the pieces of several instances; a page section may hold them all. */
async function checkSpreadRefused(run: string, saved: Saved, ids: (label: string) => string[]) {
	const { plan, table, visual } = saved;
	await expect.soft(checkDesignPlan(run, plan, table, visual)).resolves.toBeDefined();
	for (const { name, drawn } of repeated) {
		const refusal = new RegExp(name + ' is cut from ' + drawn + ' elements lying apart');
		const check = checkDesignPlan(run, ...spread(saved, name, ids(name)));
		await expect.soft(check).rejects.toThrow(refusal);
	}
	const section = checkDesignPlan(run, ...spread(saved, 'Note list', ids('Status badge')));
	await expect.soft(section).resolves.toMatchObject({ passed: true });
}
/** The scripted plan check refuses a shared part whose picture is most of the artboard; the page's own row is all of it. */
async function checkOversizedRefused(run: string, { plan, table, visual }: Saved) {
	const copy = await mkdtemp(join(tmpdir(), 'plan-oversized-'));
	try {
		await cp(run, copy, { recursive: true });
		const pictures = plan.pictures.map((p) => ({ ...p }));
		const [board] = pictures;
		const at = visual.findIndex((v) => v.name === 'Status badge');
		const { x, y, width, height, sha256 } = board;
		Object.assign(pictures[at], { x, y, width, height, sha256 });
		await writeFile(join(copy, pictures[at].file), await readFile(join(copy, board.file)));
		const whole = visual.map((v, i) => (i === at ? { ...v, sha256 } : v));
		const check = checkDesignPlan(copy, { ...plan, pictures }, table, whole);
		await expect.soft(check).rejects.toThrow(/Status badge covers 100% of the artboard/);
	} finally {
		await rm(copy, { recursive: true, force: true });
	}
}
