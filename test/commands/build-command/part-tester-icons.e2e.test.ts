import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { fixBuildJudge } from '../../../src/commands/development-tooling/build-command/buildJudge';
import { partTesterCheck } from '../../../src/commands/development-tooling/build-command/part-tester/partTesterCheck';
import type { PartReport } from '../../../src/commands/development-tooling/build-command/part-tester/partTester.types';
import { icons, reminderSheet } from './partIconFixture';
import { planLookArtboard } from './partLookFixture';
import { fixtureCheckArgv, partTesterWorkspace, realPlanFolder } from './partTesterFixture';

const rows = `${realPlanFolder}/part-rows.json`;
const part = ['Reminder card', 'shared-primitives/ReminderCard.svelte', 'section'];
const { PATH, HOME, TMPDIR, LD_LIBRARY_PATH } = process.env;
const texts = {
	...{ chip: 'Laptop overloaded', title: 'Run the weekly approvals', due: 'Due now' },
	...{ today: 'Today 18:00', tab: 'Tasks', count: '3' }
};
let workspace: Awaited<ReturnType<typeof partTesterWorkspace>>;
let out: string;
let fixed: { parts: Record<string, never>[] };
const named = (name: string) => fixed.parts.find((entry) => entry.part === name)!;

/** The fixture card judged on the rows the contract stage fixed; `wrong` asks for a wrong build. */
async function judged(stem: string, wrong = '') {
	const exit = await partTesterCheck(
		fixtureCheckArgv(out, part, stem, { ...texts, wrong }),
		workspace.root
	);
	const report = JSON.parse(readFileSync(join(out, `${stem}.json`), 'utf8')) as PartReport;
	// The fixture holds a dot for the card's crop: the card is no pixel copy of any design, so its
	// picture proof fails on every build here, and is counted apart from what these tests judge.
	const failures = report.failures.filter((failure) => failure.check !== 'picture');
	const told = failures.map(({ row, check, viewport }) => [row, check, viewport]);
	return { exit, told, failures, unproven: report.failures.length - failures.length };
}
// The size the approved artboard declares, not the 1440x900 of a plan that fixed none.
const desk = '800x600';
const small = '390x844';

/*
 * Run WL11T6 (HubRemindersPage, 16 of 16 passed): the plan held no row for an svg and none for a
 * tag's background, so a clock stood for the tick, the chips and the phone tabs had no icon or
 * badge, and every tag was one colour. The contract stage reads the small Reminders artboards
 * of the icon fixture here, by script, and the tester judges one built card on what it fixed.
 */
beforeAll(async () => {
	workspace = await partTesterWorkspace();
	out = join(workspace.root, '.cache/out');
	const plan = await planLookArtboard(workspace.root, { phone: true }, reminderSheet);
	await fixBuildJudge(workspace.root, plan, { PATH, HOME, TMPDIR, LD_LIBRARY_PATH });
	fixed = JSON.parse(readFileSync(join(workspace.root, rows), 'utf8'));
	// The card is judged at the phone size on the phone facts of the page it is the whole of.
	const phone = named('HubListDetailPage').phone;
	const parts = fixed.parts.map((entry) =>
		entry === named('Reminder card') ? { ...entry, phone } : entry
	);
	writeFileSync(join(workspace.root, rows), JSON.stringify({ ...fixed, parts }));
}, 240_000);
afterAll(() => workspace?.remove());

describe('the icons and tokens the contract stage reads from the approved artboards', () => {
	test('each icon of a crop, the token behind each chip, and what the phone repeats are fixed', () => {
		const card = named('Reminder card') as never as {
			icons: object[];
			rows: { id: string; look: { paint?: string[] } }[];
		};
		expect(card.icons).toMatchObject([
			{ id: 'e3', mark: icons.monitor, by: 'Laptop overloaded' },
			{ id: 'e13', mark: icons.tick, by: expect.stringContaining('Run the weekly approvals') },
			{ id: 'e16', mark: icons.clock }
		]);
		const paint = card.rows.map(({ id, look }) => [id, look.paint]);
		expect(paint).toEqual([
			['e6', ['--hx-color-primary-tint']],
			['e9', undefined],
			['e10', ['--hx-color-primary-tint']],
			['e11', ['--hx-color-info-soft']]
		]);
		const phone = named('HubListDetailPage').phone as { rows: object[]; icons: object[] };
		expect(phone.rows[0]).toMatchObject({ id: 'p1', value: '3', times: 2 });
		expect(phone.icons).toMatchObject([
			{ id: 'pi1', mark: icons.monitor },
			{ id: 'pi2', mark: icons.tick },
			{ id: 'pi3', mark: icons.clock },
			{ id: 'pi4', mark: icons.bars, by: expect.stringContaining('Tasks') }
		]);
	});
});

describe('a built part against the icons and tokens of its design', () => {
	test('the same icons from another set, on the same tokens, pass', async () => {
		// Nothing but its picture is refused: a part that is no copy of its crop never passes.
		const right = await judged('card-right');
		expect(right).toMatchObject({ exit: 1, told: [] });
		expect(right.unproven).toBeGreaterThan(0);
	}, 180_000);

	test('the tick built as a clock cannot pass', async () => {
		const clock = await judged('card-clock', 'clock');
		expect(clock.exit).toBe(1);
		expect(clock.told).toEqual([
			['e13', 'look', desk],
			['pi2', 'phone', small]
		]);
		expect(clock.failures[0].expected).toContain(`(e13) drawn as the design has it: ${icons.tick}`);
		expect(clock.failures[0].seen).toMatch(/^another icon: <svg/);
	}, 180_000);

	test('a chip without its icon and a tab without its icon and badge cannot pass', async () => {
		const bare = await judged('card-bare', 'bare');
		expect(bare.exit).toBe(1);
		expect(bare.told).toEqual([
			['e3', 'look', desk],
			['p1', 'phone', small],
			['pi1', 'phone', small],
			['pi4', 'phone', small]
		]);
		expect(bare.failures[0]).toMatchObject({
			expected: `the icon beside "Laptop overloaded" (e3) drawn as the design has it: ${icons.monitor}`,
			seen: 'no icon: the part draws 2 icons where the design draws 3'
		});
		expect(bare.failures[1]).toMatchObject({
			expected: '"3" shown 2 times at the phone size, as the phone design has it',
			seen: 'shown once'
		});
	}, 180_000);

	test('the due tag painted with the warning token cannot pass', async () => {
		const warm = await judged('card-warm', 'warm');
		expect(warm.exit).toBe(1);
		// The wrong token is another colour too: the tag's style says which, beside its token.
		expect(warm.told).toEqual([
			['e10', 'look', desk],
			['e10', 'style', desk]
		]);
		expect(warm.failures[1]).toMatchObject({
			expected: 'background rgb(251,235,188), as the design draws "Due now"',
			seen: 'background rgb(253,243,228)'
		});
		expect(warm.failures[0]).toMatchObject({
			expected: '"Due now" on a background of --hx-color-primary-tint, as the design has it',
			seen: expect.stringMatching(/^its background is /)
		});
	}, 180_000);
});

describe('a built icon against the colour, size and tile of its design', () => {
	test('an icon button wider than the tile the design draws its icon on cannot pass', async () => {
		// The contract names what the artboard paints: each icon's colour, its size and its tile.
		const [, tick] = (named('Reminder card') as never as { icons: object[] }).icons;
		expect(tick).toMatchObject({
			...{ id: 'e13', colour: 'rgb(59,70,80)', size: { width: 16, height: 16 } },
			tile: { id: 'e12', width: 30, height: 30, radius: 'pill' }
		});
		const wide = await judged('card-wide', 'wide');
		expect(wide.told).toEqual([
			['e13', 'look', desk],
			['e16', 'look', desk]
		]);
		expect(wide.failures[0]).toMatchObject({
			expected: expect.stringContaining('(e13) on a tile of 30x30px, as the design has it'),
			seen: 'on a tile of 44x44px'
		});
	}, 180_000);
});
