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
const part = ['Item row', 'shared-primitives/ShownItemRow.svelte', 'component'];
const example = {
	...{ name: 'Oat milk', note: 'Family added · 18:36', newLabel: 'New' },
	...{ dragLabel: 'Drag to reorder', checked: false }
};
let workspace: Awaited<ReturnType<typeof partTesterWorkspace>>;
let out: string;

/** How the approved artboard draws the item row: a 22px tick box and a 14px name on one line. */
const designed: Record<string, object> = {
	'checkbox Oat milk': { border: 'none', fill: 'none', shape: { width: 22, height: 22 } },
	'text Oat milk': { struck: false, size: 14, lines: 1 }
};

/** The fixture row judged on the real Item row's rows with those look facts, built `wrong` or not. */
async function judged(stem: string, wrong = '') {
	const argv = fixtureCheckArgv(out, part, stem, { ...example, wrong });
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
	fixRealRows(workspace.root);
	const path = join(workspace.root, rows);
	const fixed = JSON.parse(readFileSync(path, 'utf8')) as {
		parts: { part: string; rows: { kind: string; role?: string; value: string }[] }[];
	};
	const item = fixed.parts.find((row) => row.part === 'Item row')!;
	item.rows = item.rows.map((row) => {
		const look = designed[`${row.role ?? row.kind} ${row.value}`];
		return look ? { ...row, look } : row;
	});
	writeFileSync(path, JSON.stringify(fixed));
});
afterAll(() => workspace?.remove());

describe('sizes of a part against the approved artboard', () => {
	const asDesigned = 'as the design has it';

	test('a row built as the design draws it passes', async () => {
		expect(await judged('item-right')).toEqual({ exit: 0, failures: [] });
	}, 180_000);

	test('a tick box the design draws square cannot be built as a wide rectangle', async () => {
		// Run 114: the tick boxes were wide rounded rectangles; no row judged the box of a control.
		expect(await judged('item-tick', 'tick')).toEqual({
			exit: 1,
			failures: [
				[
					...['e87', 'look'],
					`checkbox "Oat milk" drawn as a 22x22px box, ${asDesigned}`,
					'a 32x22px box'
				]
			]
		});
	}, 180_000);

	test('a text cannot be built larger than the design draws it, or wrapped where it is not', async () => {
		// Run 114: the title was larger than the design's and the Due value wrapped onto two lines.
		expect(await judged('item-large', 'large')).toEqual({
			exit: 1,
			failures: [[...['e92', 'look'], `"Oat milk" in 14px text, ${asDesigned}`, '22px text']]
		});
		expect(await judged('item-wrapped', 'wrapped')).toEqual({
			exit: 1,
			failures: [
				[...['e92', 'look'], `"Oat milk" on one line, ${asDesigned}`, 'wrapped onto 2 lines']
			]
		});
	}, 240_000);
});
