import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import {
	buildSheetRequest,
	readSheetBands
} from '../../../src/commands/development-tooling/build-command/buildSheet';
import { planSheetParts } from '../../../src/commands/development-tooling/build-command/buildSheetCheck';
import { sheetHtml } from '../../../src/commands/development-tooling/build-command/buildSheetHtml';
import type { SheetBand } from '../../../src/commands/development-tooling/build-command/buildSheet.types';
import type { TaskBuildStage } from '../../../src/commands/development-tooling/build-command/buildTask.types';
import { syntheticPng } from '../../support/syntheticPng';
import { createTempDirectory } from '../../support/temporary';
import { buildPlanFixture, receiptFixture } from './buildTaskFixture';

const band = (name: string, kind: string, more: Partial<SheetBand> = {}): SheetBand => ({
	...{ name, kind, unjudged: false, lines: [] },
	...more
});

const haiku = 'claude-haiku-5-5';
const stage = (name: TaskBuildStage['stage'], result: 'pass' | 'fail', detail = '') => ({
	...{ stage: name, actor: name === 'code' ? haiku : `harness ${name}`, result, detail },
	...{ minutes: 1, costUsd: 0, ...(name === 'code' ? { turns: 1 } : {}) }
});
const stopped = stage('code', 'fail', 'worker failed: Task CLI timed out.');
const late = stage('code', 'fail', 'worker failed: stopped at the 17 min part limit');
const quiet = 'worker failed: Task CLI timed out: it printed nothing for too long.';
const calls = 'stopped at the call limit, 3 rounds; never judged';

/**
 * The receipt of the build that left the folders: the header's worker failed every round and no
 * tester judged it, the page was never started, and the two others had a round that passed.
 */
const receipt = {
	taskBuild: {
		parts: [
			{ name: 'HubListsPage', stages: [] },
			{ name: 'Header', stages: [stage('contracts', 'pass'), stopped, stopped, stopped] },
			{ name: 'List row', stages: [late, stage('code', 'pass')] },
			{ name: 'Pill', stages: [late, stage('tester', 'fail'), stage('code', 'pass')] }
		]
	}
};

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
	file(root, 'build.json', JSON.stringify(receipt));
	return { root, plan, tested, receipt: join(root, 'build.json') };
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

describe("a build's receipt as the sheet reads it", () => {
	let root = '';
	afterEach(() => rmSync(root, { recursive: true, force: true }));

	test('a part whose worker rounds all failed is a failed part; one never started is not tested', async () => {
		const source = await folders();
		root = source.root;
		const marks = async (file?: string) => {
			const parts = await planSheetParts(source.plan, source.tested, false, file);
			const bands = await readSheetBands({ ...source, parts });
			return { bands, html: sheetHtml('HubListsPage', bands) };
		};
		// Without a receipt the sheet knows the tester's verdicts alone: the marks stay as they were.
		const before = await marks();
		expect(before.html).toContain('4 parts · 1 pass · 0 fail · 3 not tested');
		expect(before.bands.some((row) => 'coders' in row)).toBe(false);
		const { bands, html } = await marks(source.receipt);
		const seen = bands.map((row) => [row.name, row.verdict, row.lines, row.coders]);
		expect(seen).toEqual([
			['Pill', 'pass', [], haiku],
			['List row', undefined, [], haiku],
			['HubListsPage', undefined, [], undefined],
			['Header', 'fail', [calls], haiku]
		]);
		expect(html).toContain('4 parts · 1 pass · 1 fail · 2 not tested');
		const head = (name: string, kind: string) =>
			`<h2>${name}</h2><span class="kind">${kind}</span>`;
		// The failed mark is the tester's own red one; a part never started keeps the muted one.
		expect(html).toContain(`${head('Header', 'section')}<span class="chip fail">FAIL</span>`);
		expect(html).toContain(`<ul class="lines"><li>${calls}</li></ul>`);
		expect(html).toContain(
			`${head('HubListsPage', 'page')}<span class="chip none">NOT TESTED</span>`
		);
	});

	test("a build's own sheet reads the failed rounds from its receipt's rows", () => {
		const build = receiptFixture().taskBuild!;
		const rounds = [
			[stage('contracts', 'pass'), stopped, stopped, stopped],
			// A tester row says a round was judged; a round that passed is no failed part.
			[late, stage('tester', 'fail', 'judge 1f: a.png expected 2 rows; seen 1')],
			[stage('code', 'fail', quiet), stage('code', 'fail', quiet)],
			[stopped, stage('code', 'pass', 'worker committed 1f')],
			[stage('contracts', 'fail', 'no task')]
		];
		build.parts.forEach((part, at) => (part.stages = rounds[at]));
		const parts = buildSheetRequest('/repo', build, buildPlanFixture()).parts;
		expect(parts.map((part) => (part as { failed?: string }).failed)).toEqual([
			calls,
			'stopped at the 17 min part limit, 1 round',
			'printed nothing for too long, 2 rounds; never judged',
			undefined,
			undefined
		]);
	});
});
