import { describe, expect, test } from 'vitest';
import { designTree } from '../../../src/commands/development-tooling/build-command/buildDesignTree';
import { iconLines } from '../../../src/commands/development-tooling/build-command/buildIconBrief';
import { partIcons } from '../../../src/commands/development-tooling/build-command/buildPartIcons';
import type { ElementLooks } from '../../../src/commands/development-tooling/build-command/designLook.types';
import { defaultSidebarIcons } from '../../../src/commands/development-tooling/build-command/designSharedShellExtract';
import { judgePart } from '../../../src/commands/development-tooling/build-command/part-tester/judgePart';
import { settleSharedParts } from '../../../src/commands/development-tooling/build-command/settleSharedParts';
import type { SharedPart } from '../../../src/commands/development-tooling/build-command/settleSharedParts.types';
import { remindersPlanFiles } from './hubRemindersFixture';
import { mockJudgeTools, sidebarDesignIcons, sidebarJudgeFixture } from './remindersJudgeFixture';

const headingBox = { x: 245, y: 18, width: 93, height: 27 };
const headingRow = { id: 'e38', kind: 'text' as const, value: 'Reminders', box: headingBox };

describe('Reminders run-HrIDzp (1a): PageTitleHeading wrong truncated text', () => {
	test('shared PageTitleHeading showing wrong truncated text ("Harness · Designs" at 184px vs "Reminders" at 93px) must FAIL', async () => {
		const tools = mockJudgeTools({
			example: { label: 'Harness · Designs' },
			texts: ['Harness · Designs'],
			built: [0, 0, 93, 24],
			root: {
				colour: 'rgb(13,26,38)',
				fontSize: 18,
				fontWeight: 700,
				letterSpacing: 0,
				lineHeight: 24
			},
			contentWidth: 184,
			clippedTexts: [{ text: 'Harness · Designs', fullWidth: 184, shownWidth: 93 }]
		});
		const style = {
			id: 'e38',
			colour: 'rgb(13,26,38)',
			fontSize: 18,
			fontWeight: 600,
			letterSpacing: 0,
			lineHeight: 25.2
		};
		const report = await judgePart(
			{
				repo: '.',
				kind: 'component',
				layout: false,
				frameSlot: false,
				target: 'packages/hub/src/components/shared-primitives/PageTitleHeading.svelte',
				rows: { part: 'PageTitleHeading', box: headingBox, style, rows: [headingRow] },
				out: '.',
				stem: 'shared-0',
				pageName: 'HubRemindersPage',
				reused: [{ part: 'HubRemindersPage', rows: [headingRow] }]
			},
			tools
		);
		expect(report.verdict).toBe('fail');
		expect(report.failures.some((f) => f.row === 'e38' && f.check === 'example')).toBe(true);
		expect(report.failures.some((f) => f.seen.includes('Harness · Designs'))).toBe(true);
		expect(
			report.failures.some((f) => /width|truncat|overflow|184/i.test(`${f.expected} ${f.seen}`))
		).toBe(true);
	});
});

describe('Reminders run-HrIDzp (1b): text overflow and width check', () => {
	test('component whose text overflows or exceeds design width must FAIL even when text string matches', async () => {
		const tools = mockJudgeTools({
			example: { label: 'Reminders' },
			texts: ['Reminders'],
			built: [0, 0, 93, 24],
			root: { colour: 'rgb(13,26,38)', fontSize: 18, fontWeight: 600 },
			contentWidth: 184,
			clippedTexts: [{ text: 'Reminders', fullWidth: 184, shownWidth: 93 }]
		});
		const report = await judgePart(
			{
				repo: '.',
				kind: 'component',
				layout: false,
				frameSlot: false,
				target: 'packages/hub/src/components/shared-primitives/PageTitleHeading.svelte',
				rows: { part: 'PageTitleHeading', box: headingBox, rows: [headingRow] },
				out: '.',
				stem: 'shared-0',
				pageName: 'HubRemindersPage'
			},
			tools
		);
		expect(report.verdict).toBe('fail');
		expect(
			report.failures.some((f) => /width|truncat|overflow|184/i.test(`${f.expected} ${f.seen}`))
		).toBe(true);
	});
});

describe('Reminders run-HrIDzp (2a): Sidebar layout 1:1 icon glyph judging', () => {
	test('shared Sidebar layout part must be judged at 1:1 for icon glyphs and FAIL when 5 nav icons differ', async () => {
		const { input, tools } = sidebarJudgeFixture();
		const report = await judgePart(input, tools);
		expect(report.verdict).toBe('fail');
		const iconFails = report.failures.filter((f) => f.check === 'look');
		expect(iconFails.length).toBeGreaterThanOrEqual(5);
		expect(iconFails.map((f) => f.row)).toEqual(
			expect.arrayContaining(['e6', 'e9', 'e18', 'e25', 'e29'])
		);
	});
});

describe('Reminders run-HrIDzp (2b): unified icon source recorded in plan', () => {
	test('plan records canonical icon names from the one icon source shared by design drawer and build brief', () => {
		const { elements } = remindersPlanFiles();
		const tree = designTree(elements);
		const looks: ElementLooks = new Map(
			sidebarDesignIcons.map((icon) => [
				icon.id,
				{
					struck: false,
					border: 'none',
					surface: false,
					icon: { points: icon.points, mark: icon.mark, size: { width: 14, height: 14 } }
				}
			])
		);
		const planned = partIcons(tree.under('e1'), { looks, tree, roots: ['e1'], rows: new Set() });
		const expected = [
			'home',
			'tasks',
			'reminders',
			'agents',
			'projects',
			'scheduled',
			'plans',
			'settings'
		];
		expect(planned.map((icon) => icon.name)).toEqual(expected);
		expect(iconLines(planned).some((l) => l.includes('home') && /hubIcons/i.test(l))).toBe(true);
		expect(defaultSidebarIcons.map((svg) => /data-icon="([^"]+)"/.exec(svg)?.[1])).toEqual(
			expected
		);
	});
});

describe('Reminders run-HrIDzp (3): button naming normalization', () => {
	test('settleSharedParts normalizes label-named buttons (NewReminderButton, ReminderRowActionButton) to style-based ActionButton/IconButton variants', () => {
		const { plan } = remindersPlanFiles();
		const shared: SharedPart[] = plan.shared.map((part) => ({
			name: part.name,
			description: part.description,
			usedBy: [...part.usedBy],
			decision: (part.decision as SharedPart['decision']) ?? 'new',
			library: (part as { library?: string }).library ?? ''
		}));
		const owners = [
			plan.name,
			...(plan.layout ?? []).map((l) => l.name),
			...plan.main.map((m) => m.name)
		];
		const settled = settleSharedParts(shared, owners, [
			'PageTitleHeading',
			'StatusChip',
			'SectionHeading',
			'NewPlanButton',
			'ItemList'
		]);
		const names = settled.components.map((c) => c.name);
		expect(names).not.toContain('NewReminderButton');
		expect(names).not.toContain('ReminderRowActionButton');
		expect(names).toContain('ActionButton');
		expect(names).toContain('IconButton');
		const actionBtn = settled.components.find((c) => c.name === 'ActionButton')!;
		expect(actionBtn.usedBy).toContain('Reminders toolbar');
		expect(actionBtn.description).toMatch(/New reminder/i);
		expect(settled.components.find((c) => c.name === 'IconButton')!.usedBy).toContain(
			'ReminderRow'
		);
		expect(names).toEqual(
			expect.arrayContaining([
				'PageTitleHeading',
				'StatusChip',
				'SectionHeading',
				'ReminderList',
				'ReminderRow'
			])
		);
	});
});
