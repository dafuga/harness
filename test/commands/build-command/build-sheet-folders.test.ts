import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { readSheetBands } from '../../../src/commands/development-tooling/build-command/buildSheet';
import { planSheetParts } from '../../../src/commands/development-tooling/build-command/buildSheetCheck';
import type { SheetBand } from '../../../src/commands/development-tooling/build-command/buildSheet.types';
import { syntheticPng } from '../../support/syntheticPng';
import { createTempDirectory } from '../../support/temporary';

const band = (name: string, kind: string, more: Partial<SheetBand> = {}): SheetBand => ({
	...{ name, kind, unjudged: false, lines: [] },
	...more
});

/** A plan run folder and a tester folder as a build leaves them, one case a part. */
async function folders() {
	const root = await createTempDirectory('build-sheet-');
	const [plan, tested] = [join(root, 'plan/HubListsPage/run-test'), join(root, 'tested')];
	for (const folder of [plan, tested]) mkdirSync(folder, { recursive: true });
	const file = (folder: string, name: string, content: string | Buffer) =>
		writeFileSync(join(folder, name), content);
	const shots = ['/gone/shared-1.swap-1440x900.png', '/gone/shared-1.example-1440x900.png'];
	file(plan, 'shared-1.png', syntheticPng(31, 29));
	file(plan, 'main-0.png', syntheticPng(519, 76));
	const proof = { built: '/gone/shared-1.built-31x29.png' };
	const pill = { part: 'Pill', verdict: 'pass', screenshots: shots, picture: proof };
	file(tested, 'shared-1.json', JSON.stringify(pill));
	file(tested, 'shared-1.example-1440x900.png', syntheticPng(23, 24));
	file(tested, 'shared-1.built-31x29.png', syntheticPng(31, 30));
	file(tested, 'shared-1.swap-1440x900.png', syntheticPng(50, 50));
	// A picture an earlier round left, with no verdict beside it, is not this build's part.
	file(tested, 'main-0.example-1440x900.png', syntheticPng(1440, 900));
	// A verdict whose proof picture is gone falls back to the example the folder holds.
	const row = {
		part: 'List row',
		kind: 'section',
		picture: { built: '/gone/ListRow.built-9x9.png' }
	};
	file(tested, 'ListRow.json', JSON.stringify(row));
	file(tested, 'ListRow.example-200x40.png', syntheticPng(200, 40));
	file(tested, 'Broken.json', '{ "part": ');
	const main = [
		{ name: 'HubListsPage', usedBy: [], image: 'artboard-0.png' },
		{ name: 'Header', usedBy: ['HubListsPage'], image: 'main-0.png' }
	];
	const shared = [
		{ name: 'Pill', usedBy: ['List row'], image: 'shared-1.png' },
		{ name: 'List row', usedBy: ['Lists table'] }
	];
	file(plan, 'run.json', JSON.stringify({ result: { main, shared } }));
	return { root, plan, tested };
}

describe("a finished build's folders as the sheet reads them", () => {
	let root = '';
	afterEach(() => rmSync(root, { recursive: true, force: true }));

	test('each part gets its crop, its verdict and the built part alone when the tester pictured it', async () => {
		const source = await folders();
		root = source.root;
		const parts = await planSheetParts(source.plan, source.tested);
		expect(parts).toEqual([
			{ name: 'Pill', kind: 'component', image: 'shared-1.png', stem: 'shared-1' },
			{ name: 'List row', kind: 'component', image: null, stem: 'ListRow' },
			{ name: 'HubListsPage', kind: 'page', image: 'artboard-0.png', stem: 'artboard-0' },
			{ name: 'Header', kind: 'section', image: 'main-0.png', stem: 'main-0' }
		]);
		const tested = await planSheetParts(source.plan, source.tested, true);
		expect(tested.map((part) => part.name)).toEqual(['Pill', 'List row']);
		const broken = { name: 'Broken', kind: 'component' as const, stem: 'Broken' };
		const bands = await readSheetBands({ ...source, parts: [...parts, broken] });
		const size = ({ width, height }: { width: number; height: number }) => `${width}x${height}`;
		const seen = bands.map((row) => ({
			...row,
			design: row.design && size(row.design),
			built: row.built && size(row.built)
		}));
		expect(seen).toEqual([
			{ ...band('Pill', 'component'), verdict: 'pass', design: '31x29', built: '31x30' },
			{ ...band('List row', 'section'), built: '200x40' },
			band('HubListsPage', 'page'),
			{ ...band('Header', 'section'), design: '519x76' },
			band('Broken', 'component', { lines: ['the tester verdict file is not valid JSON'] })
		]);
		expect(bands[0].design?.src.startsWith('data:image/png;base64,iVBOR')).toBe(true);
	});
});
