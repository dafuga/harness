import { describe, expect, test } from 'vitest';
import {
	orderBands,
	sheetHtml,
	sheetScale,
	sheetVerdict
} from '../../../src/commands/development-tooling/build-command/buildSheetHtml';
import { runTaskBuild } from '../../../src/commands/development-tooling/build-command/buildTaskStages';
import type { SheetBand } from '../../../src/commands/development-tooling/build-command/buildSheet.types';
import type { LiveReceipt } from '../../../src/commands/development-tooling/build-command/liveReceipt.types';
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
	test('picture and look failures come first, then an unjudged look; what it does not know is ignored', () => {
		const phone = { row: 'p43', check: 'phone', viewport: '390x800' };
		const drawn = { row: 'main-1.png', check: 'picture', viewport: '1440x960' };
		const [light, dark] = [
			'background rgb(246,231,180) (light yellow)',
			'rgb(117,82,0) (dark brown)'
		];
		const report = {
			...{ part: 'Filter tabs', kind: 'section', verdict: 'fail', rows: 9, renderSize: [519, 76] },
			failures: [
				{ ...phone, expected: 'button "All 6" shown', seen: 'no control with that name' },
				{ check: 'look', message: 'background #755200, design #f6e7b4', pixels: 0.4 },
				'picture: 31% of the pixels differ',
				{ ...drawn, expected: light, seen: dark }
			],
			notes: [unjudged, 'At 390x800 the 9 rows of the phone artboard were judged.'],
			screenshots: ['/gone/main-1.example-519x76.png', 7],
			picture: { built: '/gone/main-1.built-519x64.png', difference: 0.5 }
		};
		expect(sheetVerdict(report)).toEqual({
			verdict: 'fail',
			kind: 'section',
			lines: [
				`[main-1.png picture 1440x960] expected ${light}; seen ${dark}`,
				'[look] background #755200, design #f6e7b4',
				unjudged,
				'[p43 phone 390x800] expected button "All 6" shown; seen no control with that name',
				'picture: 31% of the pixels differ'
			],
			unjudged: true,
			screenshots: ['/gone/main-1.example-519x76.png'],
			built: '/gone/main-1.built-519x64.png'
		});
	});

	test('a file with nothing the sheet knows gives no verdict and no line', () => {
		const empty = { lines: [], unjudged: false, screenshots: [] };
		for (const report of [{}, null, 'pass', { verdict: 'maybe', failures: 'none', notes: 3 }])
			expect(sheetVerdict(report)).toEqual(empty);
	});
});

const bands = [
	band('HubScheduledDialog', 'page', { design: picture(1440, 960) }),
	band('Filter tabs', 'section', { design: picture(520, 76), built: picture(1848, 1000) }),
	band('Dialog surface', 'component', { design: picture(520, 960) }),
	band('List <row>', 'component', { verdict: 'pass' }),
	band('Filter count badge', 'component', { design: picture(31, 29), built: picture(23, 24) })
];

describe('the design | built sheet of a build', () => {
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

	test('the verdict is coloured, three failures are shown whole and absence is muted', () => {
		const measured = `[shared-2.png picture 1440x960] expected ${'rgb(246,231,180) '.repeat(20)}`;
		const lines = ['[e7 look] expected a; seen b', measured, 'third', 'fourth', unjudged];
		const html = sheetHtml('HubScheduledDialog', [
			band('Schedule button', 'component', { verdict: 'pass', unjudged: true, lines: [unjudged] }),
			band('Filter tabs', 'section', { verdict: 'fail', unjudged: true, lines }),
			band('Task <list>', 'component', { design: picture(479, 68) })
		]);
		expect(html).toContain('<h1>HubScheduledDialog: design | built</h1>');
		// A failed verdict counts an unjudged look itself; only an older one passed it with a note.
		expect(html).toContain(
			'3 parts · 1 pass · 1 fail · 1 not tested · 1 passed with look not judged'
		);
		expect(html).toContain(
			'<span class="chip pass">PASS</span><span class="chip fail">LOOK NOT JUDGED</span>'
		);
		expect(html).toContain(`<ul class="lines"><li>${unjudged}</li></ul>`);
		expect(html).toContain('<span class="chip fail">FAIL</span>');
		expect(html).toContain(
			`<li>[e7 look] expected a; seen b</li><li>${measured}</li><li>third</li><li>and 2 more</li></ul>`
		);
		expect(html).not.toContain('fourth');
		// No verdict and no picture are absences: muted text, never the red of a failed check.
		expect(html).toContain('<h2>Task &lt;list&gt;</h2>');
		expect(html).toContain('<span class="chip none">NOT TESTED</span>');
		expect(html).toContain('<p class="none">no built picture</p>');
		expect(html).toMatch(/\.none\{color:#5a6674/);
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
