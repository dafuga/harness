import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { partTesterCheck } from '../../../src/commands/development-tooling/build-command/part-tester/partTesterCheck';
import type { PartReport } from '../../../src/commands/development-tooling/build-command/part-tester/partTester.types';
import {
	fixRealRows,
	fixtureCheckArgv,
	partTesterWorkspace,
	realPlanFolder
} from './partTesterFixture';

const rows = `${realPlanFolder}/part-rows.json`;
const part = ['New badge', 'shared-primitives/StyleBadge.svelte', 'component'];
let workspace: Awaited<ReturnType<typeof partTesterWorkspace>>;
let out: string;

/**
 * What the contract stage reads where the approved artboard draws a chip the way build #1's
 * design draws its Schedule button: light yellow, a 1px border, pill corners and bold text.
 */
const designed = {
	...{ width: 44, height: 20, background: 'rgb(254,243,199)' },
	border: { width: 1, line: 'solid', colour: 'rgb(253,230,138)' },
	...{ radius: 'pill', padding: [2, 8, 2, 8] },
	...{ colour: 'rgb(146,64,14)', fontSize: 12, fontWeight: 700 }
};

/** Fix the real rows with those facts on the badge's crop root, or on the row that shows its text. */
function fix(where: 'root' | 'row') {
	fixRealRows(workspace.root);
	const path = join(workspace.root, rows);
	const fixed = JSON.parse(readFileSync(path, 'utf8')) as {
		parts: { part: string; style?: object; rows: { id: string; look?: object }[] }[];
	};
	const badge = fixed.parts.find((row) => row.part === 'New badge')!;
	if (where === 'root') badge.style = { id: badge.rows[0].id, ...designed };
	else badge.rows[0].look = { struck: false, style: designed };
	writeFileSync(path, JSON.stringify(fixed));
}

/** The fixture badge judged on the real New badge's rows with those facts, built `wrong` or not. */
async function judged(stem: string, wrong = '') {
	const argv = fixtureCheckArgv(out, part, stem, { label: 'New', wrong });
	const exit = await partTesterCheck(argv, workspace.root);
	const report = JSON.parse(readFileSync(join(out, `${stem}.json`), 'utf8')) as PartReport;
	const failures = report.failures.map(({ row, check, expected, seen }) => [
		...[row, check],
		...[expected, seen]
	]);
	return { exit, failures };
}

beforeAll(async () => {
	workspace = await partTesterWorkspace();
	out = join(workspace.root, '.cache/out');
});
afterAll(() => workspace?.remove());

describe('the style of a part against the approved artboard', () => {
	test('a part whose text and roles match cannot pass in another fill, border, corner or weight', async () => {
		// Build #1 (HubScheduledDialog): the Schedule button and the count badges were dark brown
		// for the design's light yellow and grey, "Paused" was no pill, and 12 of 14 parts passed.
		fix('root');
		expect(await judged('badge-right')).toEqual({ exit: 0, failures: [] });
		const drawn = 'as the design draws this part (e95)';
		const refused = async (wrong: string, expected: string, seen: string) =>
			expect(await judged(`badge-${wrong}`, wrong)).toEqual({
				exit: 1,
				failures: [['e95', 'style', `${expected}, ${drawn}`, seen]]
			});
		await refused('dark', 'background rgb(254,243,199)', 'background rgb(107,70,11)');
		await refused('bare', 'border 1px solid rgb(253,230,138)', 'no border');
		await refused('square', 'radius pill', 'radius 4px');
		await refused('regular', 'bold text (700)', 'regular text (400)');
	}, 300_000);

	test('the same facts on a row are judged on the element that shows the row', async () => {
		fix('row');
		expect(await judged('row-right')).toEqual({ exit: 0, failures: [] });
		const expected = 'background rgb(254,243,199), as the design draws "New"';
		expect(await judged('row-dark', 'dark')).toEqual({
			exit: 1,
			failures: [['e95', 'style', expected, 'background rgb(107,70,11)']]
		});
	}, 180_000);
});
