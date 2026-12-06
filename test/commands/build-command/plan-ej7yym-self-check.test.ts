import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { checkDesignPlan } from '../../../src/commands/development-tooling/build-command/checkDesignPlan';
import type { Visual } from '../../../src/commands/development-tooling/build-command/checkDesignPlan.types';
import type { Elements } from '../../../src/commands/development-tooling/build-command/designCropCandidates.types';
import type { BoardSnapshot } from '../../../src/commands/development-tooling/build-command/designSelfCheckDefects.types';
import { productRuleProblems } from '../../../src/commands/development-tooling/build-command/designShellAndRuleChecks';
import { withTempRepo } from '../../support/temporary';

function tinyPng(width: number, height: number): Buffer {
	const buf = Buffer.alloc(24);
	Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0);
	buf.writeUInt32BE(width, 16);
	buf.writeUInt32BE(height, 20);
	return buf;
}

const sha = (buf: Buffer) => createHash('sha256').update(buf).digest('hex');

interface CropSpec {
	name: string;
	ids: string[];
	description?: string;
	decision?: string;
	designMatch?: string | null;
	usedBy?: string[];
	box: { x: number; y: number; width: number; height: number };
}

async function writeCrops(run: string, prefix: 'main' | 'shared', specs: CropSpec[]) {
	const entries = [];
	for (const [i, spec] of specs.entries()) {
		const file = `${prefix}-${i}.png`;
		const png = tinyPng(spec.box.width, spec.box.height);
		await writeFile(join(run, file), png);
		const digest = sha(png);
		entries.push({
			picture: { name: spec.name, file, ...spec.box, sha256: digest },
			visual: { name: spec.name, image: file, sha256: digest, elementIds: spec.ids, verdict: 'OK', model: 'code', reason: 'ok' },
			mainRow: { name: spec.name, description: spec.description, image: file },
			sharedRow: {
				name: spec.name,
				description: spec.description,
				image: file,
				decision: spec.decision ?? 'new',
				designMatch: spec.designMatch ?? null,
				usedBy: spec.usedBy ?? ['ExamplePage']
			},
			link: `/${file})`
		});
	}
	return entries;
}

async function writeCheckRun(spec: {
	root: string;
	name: string;
	elements: Elements;
	sharedParts: CropSpec[];
	mainExtra?: CropSpec[];
}) {
	const run = join(spec.root, spec.name);
	await mkdir(run, { recursive: true });
	const boardPng = tinyPng(1440, 960);
	await writeFile(join(run, 'artboard-0.png'), boardPng);
	await writeFile(join(run, 'elements.json'), JSON.stringify(spec.elements));
	const mainRows = await writeCrops(run, 'main', spec.mainExtra ?? []);
	const sharedRows = await writeCrops(run, 'shared', spec.sharedParts);
	const boardSha = sha(boardPng);
	const pictures = [
		{ name: 'ExamplePage', file: 'artboard-0.png', x: 0, y: 0, width: 1440, height: 960, sha256: boardSha },
		...mainRows.map((r) => r.picture),
		...sharedRows.map((r) => r.picture)
	];
	const visual: Visual[] = [
		{ name: 'ExamplePage', image: 'artboard-0.png', sha256: boardSha, elementIds: [], verdict: 'OK', model: 'code', reason: 'ok' },
		...mainRows.map((r) => r.visual),
		...sharedRows.map((r) => r.visual)
	];
	const tableText = ['Non-visual modules', '/artboard-0.png)', ...mainRows.map((r) => r.link), ...sharedRows.map((r) => r.link)].join('\n');
	await writeFile(join(run, 'plan.txt'), tableText + '\n');
	const plan = {
		pictures,
		main: [{ name: 'ExamplePage', image: 'artboard-0.png' }, ...mainRows.map((r) => r.mainRow)],
		shared: sharedRows.map((r) => r.sharedRow),
		data: [],
		generation: {
			steps: [{ stage: 'data', costUsd: 0 }, { stage: 'main', costUsd: 0 }, { stage: 'shared', costUsd: 0 }],
			costUsd: 0
		}
	};
	return { run, plan, tableText, visual };
}

const workElements: Elements = [
	{ id: 'e190', parent: '-', tag: 'div', role: 'dialog', label: '', text: '', size: '680x732', rect: { x: 380, y: 114, width: 680, height: 732 }, painted: true, trimmed: false },
	{ id: 'e198', parent: 'e190', tag: 'div', role: '', label: '', text: '', size: '678x45', rect: { x: 381, y: 185, width: 678, height: 45 }, painted: false, trimmed: false },
	{ id: 'e199', parent: 'e198', tag: 'div', role: '', label: '', text: '', size: '199x33', rect: { x: 401, y: 185, width: 199, height: 33 }, painted: true, style: 'bg:rgb(227, 230, 234);fg:rgb(26, 35, 48);border:none', trimmed: false },
	{ id: 'e200', parent: 'e199', tag: 'button', role: '', label: '', text: 'Soonest first', size: '102x27', rect: { x: 404, y: 188, width: 102, height: 27 }, painted: true, style: 'bg:rgb(250, 252, 254);fg:rgb(26, 35, 48);border:none', trimmed: false },
	{ id: 'e201', parent: 'e199', tag: 'button', role: '', label: '', text: 'By project', size: '88x27', rect: { x: 509, y: 188, width: 88, height: 27 }, painted: false, style: '', trimmed: false },
	{ id: 'e203', parent: 'e190', tag: 'div', role: '', label: '', text: '', size: '638x596', rect: { x: 401, y: 229, width: 638, height: 596 }, painted: true, trimmed: false },
	{ id: 'e204', parent: 'e203', tag: 'div', role: '', label: '', text: '', size: '636x54', rect: { x: 402, y: 230, width: 636, height: 54 }, painted: false, trimmed: false },
	{ id: 'e208', parent: 'e204', tag: 'span', role: '', label: '', text: 'Due now', size: '89x20', rect: { x: 935, y: 247, width: 89, height: 20 }, painted: true, style: 'bg:rgb(246, 217, 220);fg:rgb(163, 34, 46);border:none', trimmed: false },
	{ id: 'e209', parent: 'e203', tag: 'div', role: '', label: '', text: '', size: '636x54', rect: { x: 402, y: 284, width: 636, height: 54 }, painted: false, trimmed: false },
	{ id: 'e238', parent: 'e209', tag: 'span', role: '', label: '', text: 'Mon', size: '42x20', rect: { x: 982, y: 301, width: 42, height: 20 }, painted: true, style: 'bg:rgb(227, 230, 234);fg:rgb(68, 77, 88);border:none', trimmed: false }
];

function boardWithText(bodyText: string): BoardSnapshot {
	return {
		artboard: 'Desktop',
		width: 1440,
		height: 960,
		notes: [],
		cards: [],
		actions: [],
		statusChips: [],
		topIconBadges: [],
		navItems: [],
		activeNavItems: [],
		topNavItems: [],
		tabItems: [],
		activeTabItems: [],
		searchBoxes: [],
		statusBlocks: [],
		lists: [],
		bodyText
	};
}

describe('ej7yym self-check guards for HubWorkDialog plan and design copy rules', () => {
	test('ej7yym (1): rejects main Work list whose elements lie inside shared ItemList', () =>
		withTempRepo(async ({ root }) => {
			const ctx = await writeCheckRun({
				root,
				name: 'run-main-inside-shared',
				elements: workElements,
				sharedParts: [{ name: 'ItemList', ids: ['e203'], decision: 'reuse', designMatch: 'ItemList', usedBy: ['Work list', 'ExamplePage'], box: { x: 397, y: 225, width: 646, height: 604 } }],
				mainExtra: [{ name: 'Work list', ids: ['e204', 'e209'], description: 'Work items.', box: { x: 402, y: 230, width: 636, height: 112 } }]
			});
			await expect(checkDesignPlan(ctx.run, ctx.plan, ctx.tableText, ctx.visual)).rejects.toThrow(/duplicates shared/i);
		}));

	test('ej7yym (2): rejects segmented control typed as TextButton or split into a duplicate option button', () =>
		withTempRepo(async ({ root }) => {
			const mistyped = await writeCheckRun({
				root,
				name: 'run-seg-mistyped',
				elements: workElements,
				sharedParts: [
					{ name: 'TextButton', ids: ['e200', 'e201'], decision: 'adapt', designMatch: 'TextButton', box: { x: 403, y: 187, width: 195, height: 29 } }
				]
			});
			await expect(checkDesignPlan(mistyped.run, mistyped.plan, mistyped.tableText, mistyped.visual)).rejects.toThrow(/segmented/i);

			const splitDup = await writeCheckRun({
				root,
				name: 'run-seg-dup',
				elements: workElements,
				sharedParts: [
					{ name: 'SegmentedControl', ids: ['e199'], decision: 'new', designMatch: null, box: { x: 401, y: 185, width: 199, height: 33 } },
					{ name: 'SegmentedControl button', ids: ['e200'], decision: 'reuse', designMatch: 'TextButton', usedBy: ['SegmentedControl'], box: { x: 403, y: 187, width: 106, height: 29 } }
				]
			});
			await expect(checkDesignPlan(splitDup.run, splitDup.plan, splitDup.tableText, splitDup.visual)).rejects.toThrow(/segmented/i);
		}));

	test('ej7yym (3): rejects new DayChip alongside StatusBadge instead of a style variant', () =>
		withTempRepo(async ({ root }) => {
			const ctx = await writeCheckRun({
				root,
				name: 'run-day-chip',
				elements: workElements,
				sharedParts: [
					{ name: 'StatusBadge', ids: ['e208'], decision: 'reuse', designMatch: 'StatusBadge', box: { x: 931, y: 243, width: 97, height: 28 } },
					{ name: 'DayChip', ids: ['e238'], decision: 'new', designMatch: null, box: { x: 978, y: 297, width: 50, height: 28 } }
				]
			});
			await expect(checkDesignPlan(ctx.run, ctx.plan, ctx.tableText, ctx.visual)).rejects.toThrow(/StatusBadge.*variant|DayChip/i);
		}));
});

describe('ej7yym design copy check (design-patterns rule 5)', () => {
	test('ej7yym (1b): allows a main section inside a PascalCase CardFrame wrapper', () =>
		withTempRepo(async ({ root }) => {
			const ctx = await writeCheckRun({
				root,
				name: 'run-main-inside-cardframe',
				elements: workElements,
				sharedParts: [{ name: 'CardFrame', ids: ['e203'], decision: 'reuse', designMatch: 'CardFrame', usedBy: ['ExamplePage'], box: { x: 397, y: 225, width: 646, height: 604 } }],
				mainExtra: [{ name: 'Work list', ids: ['e204', 'e209'], description: 'Work items.', box: { x: 402, y: 230, width: 636, height: 112 } }]
			});
			const checked = await checkDesignPlan(ctx.run, ctx.plan, ctx.tableText, ctx.visual);
			expect(checked.passed).toBe(true);
		}));

	test('ej7yym (4): design copy check rejects "overdue 20m" / "overdue 2h" and accepts "Due now"', () => {
		const bad = productRuleProblems([boardWithText('Approve the Nudge production window overdue 20m')], false, 'HubWorkDialog');
		expect(bad.some((p) => /Due now/i.test(p.problem) && /overdue 20m/i.test(p.problem))).toBe(true);
		const badHours = productRuleProblems([boardWithText('Review release notes overdue 2h')], false, 'HubWorkDialog');
		expect(badHours.some((p) => /Due now/i.test(p.problem))).toBe(true);
		const ok = productRuleProblems([boardWithText('Approve the Nudge production window Due now in 25m tomorrow 07:00')], false, 'HubWorkDialog');
		expect(ok).toEqual([]);
	});
});
