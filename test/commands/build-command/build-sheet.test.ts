import { describe, expect, test } from 'vitest';
import {
	orderBands,
	sheetHtml,
	sheetScale,
	sheetVerdict
} from '../../../src/commands/development-tooling/build-command/buildSheetHtml';
import { buildSheetRequest } from '../../../src/commands/development-tooling/build-command/buildSheet';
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

describe('the section-level look on the sheet', () => {
	test('a section that looks different is outlined on the built picture and named', () => {
		const sections = {
			at: { x: 4, y: 4 },
			scores: [
				{
					name: 'Show done',
					box: { x: 10, y: 2, width: 60, height: 20 },
					score: 0.188,
					flagged: true
				},
				{
					name: 'surround',
					box: { x: 0, y: 0, width: 91, height: 30 },
					score: 0.01,
					flagged: false
				}
			]
		};
		const { flags } = sheetVerdict({ verdict: 'fail', picture: { built: 'chip.png' }, sections });
		// The section is measured from the part's own box; the outline lies in the built picture.
		expect(flags).toEqual([
			{ name: 'Show done', score: 0.188, x: 14, y: 6, width: 60, height: 20 }
		]);
		const built = picture(1848, 80);
		const html = sheetHtml('HubWorkDialog', [band('Chip', 'component', { built, flags })]);
		expect(html).toContain('<li>Sections that look different: Show done 19%</li>');
		// The picture is shown at half its size to fit the column, and the outline with it.
		expect(html).toContain('<i class="flag" style="left:7px;top:3px;width:30px;height:10px"></i>');
		// A layout shown whole, and a verdict from before the section look, have no outline.
		const whole = { shell: { name: 'slot' }, screenshots: ['a.example-1x1.png'], sections };
		expect(sheetVerdict(whole).flags).toBeUndefined();
		expect(sheetHtml('Page', [band('Chip', 'component', { built })])).not.toContain('class="flag"');
	});
});

describe('who wrote a part, on the sheet', () => {
	test('a band names the model of each round; a part no coder wrote names none', () => {
		const build = receiptFixture().taskBuild!;
		const wrote = (actor: string, turns = 2) => ({
			...{ stage: 'code' as const, actor, result: 'fail' as const, detail: '', minutes: 1 },
			...{ costUsd: turns ? 0.5 : 0, turns }
		});
		const haiku = wrote('claude-haiku-5-5');
		// A round that lost the network wrote nothing: it is no round of the part.
		build.parts[0].stages = [
			haiku,
			haiku,
			wrote('claude-sonnet-5-5', 0),
			wrote('claude-sonnet-5-5')
		];
		const coders = 'claude-haiku-5-5 x2, claude-sonnet-5-5';
		const parts = buildSheetRequest('/repo', build, buildPlanFixture()).parts;
		expect(parts.map((part) => (part as { coders?: string }).coders)).toEqual([
			coders,
			...Array(4).fill(undefined)
		]);
		const named = band('Pill', 'component', { verdict: 'pass', ...{ coders } });
		const html = sheetHtml('HubListsPage', [named, band('Header', 'section')]);
		expect(html.split('written by')).toHaveLength(2);
		expect(html).toContain(`<span class="sizes">written by ${coders}</span>`);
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
