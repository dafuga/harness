import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { readSheetBands } from '../../../src/commands/development-tooling/build-command/buildSheet';
import { planSheetParts } from '../../../src/commands/development-tooling/build-command/buildSheetCheck';
import {
	orderBands,
	sheetHtml,
	sheetScale,
	sheetVerdict
} from '../../../src/commands/development-tooling/build-command/buildSheetHtml';
import { runTaskBuild } from '../../../src/commands/development-tooling/build-command/buildTaskStages';
import type { SheetBand } from '../../../src/commands/development-tooling/build-command/buildSheet.types';
import type { LiveReceipt } from '../../../src/commands/development-tooling/build-command/liveReceipt.types';
import { syntheticPng } from '../../support/syntheticPng';
import { createTempDirectory } from '../../support/temporary';
import { buildPlanFixture, fakePorts, receiptFixture } from './buildTaskFixture';

const picture = (width: number, height: number) => ({
	src: 'data:image/png;base64,AA',
	width,
	height
});
const band = (name: string, kind: string, more: Partial<SheetBand> = {}): SheetBand => ({
	...{ name, kind, unjudged: false, lines: [] },
	...more
});
const unjudged = "look not judged on 1 of this part's design elements (e7): e7 moved";

describe('a tester verdict as the sheet reads it', () => {
	test('failed checks come first, then a look that was not judged; what it does not know is ignored', () => {
		const phone = { row: 'p43', check: 'phone', viewport: '390x800' };
		const report = {
			...{ part: 'Filter tabs', kind: 'section', verdict: 'fail', rows: 9, renderSize: [519, 76] },
			failures: [
				{ ...phone, expected: 'button "All 6" shown', seen: 'no control with that name' },
				{ check: 'look', message: 'background #755200, design #f6e7b4', pixels: 0.4 },
				'picture: 31% of the pixels differ'
			],
			notes: [unjudged, 'At 390x800 the 9 rows of the phone artboard were judged.'],
			screenshots: ['/gone/main-1.example-519x76.png', 7]
		};
		expect(sheetVerdict(report)).toEqual({
			verdict: 'fail',
			kind: 'section',
			lines: [
				'[p43 phone 390x800] expected button "All 6" shown; seen no control with that name',
				'[look] background #755200, design #f6e7b4',
				'picture: 31% of the pixels differ',
				unjudged
			],
			unjudged: true,
			screenshots: ['/gone/main-1.example-519x76.png']
		});
	});

	test('a file with nothing the sheet knows gives no verdict and no line', () => {
		const empty = { lines: [], unjudged: false, screenshots: [] };
		for (const report of [{}, null, 'pass', { verdict: 'maybe', failures: 'none', notes: 3 }])
			expect(sheetVerdict(report)).toEqual(empty);
	});
});

describe('the design | built sheet of a build', () => {
	const bands = [
		band('HubScheduledDialog', 'page', { design: picture(1440, 960) }),
		band('Filter tabs', 'section', { design: picture(520, 76), built: picture(1848, 1000) }),
		band('Dialog surface', 'component', { design: picture(520, 960) }),
		band('List <row>', 'component', { verdict: 'pass' }),
		band('Filter count badge', 'component', { design: picture(31, 29), built: picture(23, 24) })
	];

	test('reads bottom-up: components by crop area, then sections, then the page', () => {
		expect(orderBands(bands).map((row) => row.name)).toEqual([
			'Filter count badge',
			'Dialog surface',
			'List <row>',
			'Filter tabs',
			'HubScheduledDialog'
		]);
	});

	test('a crop is never enlarged, and both sides shrink alike to fit the column', () => {
		expect(sheetScale(bands[4])).toBe(1);
		expect(sheetScale(bands[1])).toBe(0.5);
		expect(sheetScale(bands[3])).toBe(1);
		const html = sheetHtml('HubScheduledDialog', bands);
		expect(html).toContain('width="31" height="29"');
		expect(html).toContain('width="23" height="24"');
		expect(html).toContain('width="260" height="38"');
		expect(html).toContain('width="924" height="500"');
		expect(html).toContain('design 520×76 · built 1848×1000 · both shown at 50%');
		expect(html).toContain('design 31×29 · built 23×24</span>');
	});

	test('the verdict is coloured, an unjudged look is a failure and absence is muted', () => {
		const lines = ['[e7 look] expected a; seen b', 'second', 'third', 'fourth', unjudged];
		const html = sheetHtml('HubScheduledDialog', [
			band('Schedule button', 'component', { verdict: 'pass', unjudged: true, lines: [unjudged] }),
			band('Filter tabs', 'section', { verdict: 'fail', lines }),
			band('Task <list>', 'component', { design: picture(479, 68) })
		]);
		expect(html).toContain('<h1>HubScheduledDialog: design | built</h1>');
		expect(html).toContain('3 parts · 1 pass · 1 fail · 1 not tested · look not judged on 1');
		expect(html).toContain(
			'<span class="chip pass">PASS</span><span class="chip fail">LOOK NOT JUDGED</span>'
		);
		expect(html).toContain(`<ul class="lines"><li>${unjudged}</li></ul>`);
		expect(html).toContain('<span class="chip fail">FAIL</span>');
		expect(html).toContain(
			'<li>[e7 look] expected a; seen b</li><li>second</li><li>and 3 more</li></ul>'
		);
		expect(html).not.toContain('third');
		// No verdict and no picture are absences: muted text, never the red of a failed check.
		expect(html).toContain('<h2>Task &lt;list&gt;</h2>');
		expect(html).toContain('<span class="chip none">NOT TESTED</span>');
		expect(html).toContain('<p class="none">no built picture</p>');
		expect(html).toMatch(/\.none\{color:#5a6674/);
	});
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
	const pill = { part: 'Pill', verdict: 'pass', screenshots: shots };
	file(tested, 'shared-1.json', JSON.stringify(pill));
	file(tested, 'shared-1.example-1440x900.png', syntheticPng(23, 24));
	file(tested, 'shared-1.swap-1440x900.png', syntheticPng(50, 50));
	// A picture an earlier round left, with no verdict beside it, is not this build's part.
	file(tested, 'main-0.example-1440x900.png', syntheticPng(1440, 900));
	file(tested, 'ListRow.json', JSON.stringify({ part: 'List row', kind: 'section' }));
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

	test('each part gets its crop, its verdict and the built picture the verdict names', async () => {
		const source = await folders();
		root = source.root;
		const parts = await planSheetParts(source.plan, source.tested);
		expect(parts).toEqual([
			{ name: 'Pill', kind: 'component', image: 'shared-1.png', stem: 'shared-1' },
			{ name: 'List row', kind: 'component', image: null, stem: 'ListRow' },
			{ name: 'HubListsPage', kind: 'page', image: 'artboard-0.png', stem: 'artboard-0' },
			{ name: 'Header', kind: 'section', image: 'main-0.png', stem: 'main-0' }
		]);
		const broken = { name: 'Broken', kind: 'component' as const, stem: 'Broken' };
		const bands = await readSheetBands({ ...source, parts: [...parts, broken] });
		const size = ({ width, height }: { width: number; height: number }) => `${width}x${height}`;
		const seen = bands.map((row) => ({
			...row,
			design: row.design && size(row.design),
			built: row.built && size(row.built)
		}));
		expect(seen).toEqual([
			{ ...band('Pill', 'component'), verdict: 'pass', design: '31x29', built: '23x24' },
			{ ...band('List row', 'section'), built: '200x40' },
			band('HubListsPage', 'page'),
			{ ...band('Header', 'section'), design: '519x76' },
			band('Broken', 'component', { lines: ['the tester verdict file is not valid JSON'] })
		]);
		expect(bands[0].design?.src.startsWith('data:image/png;base64,iVBOR')).toBe(true);
	});
});

describe('a task build ends with its sheet', () => {
	async function built(fake: ReturnType<typeof fakePorts>) {
		const saved: unknown[] = [];
		const save = async (next: LiveReceipt) => void saved.push(next.taskBuild?.sheet);
		const result = await runTaskBuild(receiptFixture(), buildPlanFixture(), fake.ports, save);
		return { status: result.status, sheet: result.taskBuild?.sheet, stored: saved.at(-1) };
	}
	const path = '/tested/HubListsPage/sheet-of-5.png';

	test('a passed build and a blocked build both record the sheet in the stored receipt', async () => {
		expect(await built(fakePorts())).toEqual({
			status: 'built',
			sheet: { path },
			stored: { path }
		});
		const blocked = await built(fakePorts((module) => ({ checkPassed: module !== 'hub.Pill' })));
		expect(blocked).toEqual({ status: 'build-blocked', sheet: { path }, stored: { path } });
	});

	test('a sheet that cannot be drawn records why and never changes the verdict', async () => {
		const reason = "browserType.launch: Executable doesn't exist";
		const fake = fakePorts({}, { sheet: `${reason}\n    at launch (chromium.js:1)` });
		expect(await built(fake)).toEqual({ status: 'built', sheet: { reason }, stored: { reason } });
	});
});
