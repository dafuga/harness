import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { checkDesignPlan } from '../../../src/commands/development-tooling/build-command/checkDesignPlan';
import type { Visual } from '../../../src/commands/development-tooling/build-command/checkDesignPlan.types';
import type { Elements } from '../../../src/commands/development-tooling/build-command/designCropCandidates.types';
import { duplicatePictureFaults } from '../../../src/commands/development-tooling/build-command/duplicatePartPicture';
import {
	partsSheetReviewFault,
	runPartsSheetReview
} from '../../../src/commands/development-tooling/build-command/partsSheetReview';
import { withTempRepo } from '../../support/temporary';
import { cropPng } from './planApprovalFixture';

function tinyPng(width: number, height: number): Buffer {
	const buf = Buffer.alloc(24);
	Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0);
	buf.writeUInt32BE(width, 16);
	buf.writeUInt32BE(height, 20);
	return buf;
}

const sha = (buf: Buffer) => createHash('sha256').update(buf).digest('hex');

const trackerTabElements: Elements = [
	{ id: 'e1', parent: '-', tag: 'main', role: '', label: '', text: '', size: '1440x600', rect: { x: 0, y: 0, width: 1440, height: 600 }, painted: false, trimmed: false },
	{ id: 'e10', parent: 'e1', tag: 'div', role: 'tablist', label: '', text: '', size: '130x38', rect: { x: 32, y: 76, width: 130, height: 38 }, painted: true, style: 'bg:#f2f5fa;border:#d4dae3', trimmed: false },
	{ id: 'e11', parent: 'e10', tag: 'div', role: 'tab', label: '', text: 'All', size: '50x30', rect: { x: 36, y: 80, width: 50, height: 30 }, painted: true, style: 'bg:#e0e6ef', trimmed: false },
	{ id: 'e12', parent: 'e10', tag: 'div', role: 'tab', label: '', text: 'Active', size: '70x30', rect: { x: 88, y: 80, width: 70, height: 30 }, painted: false, style: '', trimmed: false }
];

async function writeMinimalRun(spec: {
	root: string;
	name: string;
	elements: Elements;
	shared: { name: string; ids: string[]; decision: string; designMatch: string | null; box: { x: number; y: number; width: number; height: number } }[];
	partsSheetReview?: { passed: boolean; findings: { category: string; parts: string[]; reason: string }[] };
}) {
	const run = join(spec.root, spec.name);
	await mkdir(run, { recursive: true });
	const board = tinyPng(1440, 600);
	await writeFile(join(run, 'artboard-0.png'), board);
	await writeFile(join(run, 'elements.json'), JSON.stringify(spec.elements));
	if (spec.partsSheetReview) {
		await writeFile(join(run, 'parts-sheet-review.json'), JSON.stringify(spec.partsSheetReview));
	}
	const pictures = [{ name: 'ExamplePage', file: 'artboard-0.png', x: 0, y: 0, width: 1440, height: 600, sha256: sha(board) }];
	const visual: Visual[] = [{ name: 'ExamplePage', image: 'artboard-0.png', sha256: sha(board), elementIds: [], verdict: 'OK', model: 'code', reason: 'ok' }];
	const sharedRows = [];
	const links = ['/artboard-0.png)'];
	for (const [i, item] of spec.shared.entries()) {
		const file = `shared-${i}.png`;
		const png = tinyPng(item.box.width, item.box.height);
		await writeFile(join(run, file), png);
		pictures.push({ name: item.name, file, ...item.box, sha256: sha(png) });
		visual.push({ name: item.name, image: file, sha256: sha(png), elementIds: item.ids, verdict: 'OK', model: 'code', reason: 'ok' });
		sharedRows.push({ name: item.name, image: file, decision: item.decision, designMatch: item.designMatch, usedBy: ['ExamplePage'] });
		links.push(`/${file})`);
	}
	const tableText = ['Non-visual modules', ...links].join('\n');
	await writeFile(join(run, 'plan.txt'), tableText + '\n');
	const plan = {
		pictures,
		main: [{ name: 'ExamplePage', image: 'artboard-0.png' }],
		shared: sharedRows,
		data: [],
		generation: { steps: [{ stage: 'data', costUsd: 0 }, { stage: 'main', costUsd: 0 }, { stage: 'shared', costUsd: 0 }], costUsd: 0 }
	};
	return { run, plan, tableText, visual };
}

describe('ej7yym CoS add: cross-kind & containment duplicate crops', () => {
	test('catches HubComputerDetailDialog (run-0mJzer) Capacity status == Card frame and HubTrackerOverviewPage Project card == CardFrame', () => {
		const computerBox = { x: 423, y: 284, width: 594, height: 141, sha256: 'same-card' };
		const computerFaults = duplicatePictureFaults([
			{ name: 'Capacity status', file: 'main-0.png', ...computerBox },
			{ name: 'Card frame', file: 'shared-0.png', ...computerBox, usedBy: ['Capacity status'] }
		]);
		expect(computerFaults.length).toBeGreaterThan(0);

		const trackerBox = { x: 32, y: 134, width: 240, height: 240, sha256: 'same-tile' };
		const trackerFaults = duplicatePictureFaults([
			{ name: 'Project card', file: 'main-0.png', ...trackerBox },
			{ name: 'CardFrame', file: 'shared-0.png', ...trackerBox, usedBy: ['Project card'] }
		]);
		expect(trackerFaults.length).toBeGreaterThan(0);
	});

	test('catches VaultAddLoginDialog (run-ISWh5R) Login card == Detail card and HubWorkDialog Work list inside ItemList', () => {
		const loginBox = { x: 400, y: 160, width: 560, height: 420, sha256: 'same-login' };
		const loginFaults = duplicatePictureFaults([
			{ name: 'Login card', file: 'main-0.png', ...loginBox },
			{ name: 'Detail card', file: 'shared-0.png', ...loginBox }
		]);
		expect(loginFaults.length).toBeGreaterThan(0);

		const workFaults = duplicatePictureFaults([
			{ name: 'Work list', file: 'main-1.png', x: 402, y: 230, width: 636, height: 270, sha256: 'five-rows' },
			{ name: 'ItemList', file: 'shared-2.png', x: 397, y: 225, width: 646, height: 604, sha256: 'eleven-rows' }
		]);
		expect(workFaults.length).toBeGreaterThan(0);
	});
});

describe('ej7yym CoS add: tablist segmented control, plan copy rules, and parts-sheet vision review', () => {
	test('HubTrackerOverviewPage (run-ULEqQp): rejects All/Active tablist typed as StatusFilterChip or split into tab part', () =>
		withTempRepo(async ({ root }) => {
			const mistyped = await writeMinimalRun({
				root,
				name: 'run-tablist-chip',
				elements: trackerTabElements,
				shared: [{ name: 'Status filter chip', ids: ['e10'], decision: 'reuse', designMatch: 'StatusFilterChip', box: { x: 28, y: 72, width: 138, height: 46 } }]
			});
			await expect(checkDesignPlan(mistyped.run, mistyped.plan, mistyped.tableText, mistyped.visual)).rejects.toThrow(/segmented/i);

			const splitTab = await writeMinimalRun({
				root,
				name: 'run-tablist-split',
				elements: trackerTabElements,
				shared: [
					{ name: 'Project filter tabs', ids: ['e10'], decision: 'new', designMatch: null, box: { x: 28, y: 72, width: 138, height: 46 } },
					{ name: 'Project filter tabs tab', ids: ['e11'], decision: 'new', designMatch: null, box: { x: 34, y: 78, width: 54, height: 34 } }
				]
			});
			await expect(checkDesignPlan(splitTab.run, splitTab.plan, splitTab.tableText, splitTab.visual)).rejects.toThrow(/segmented/i);
		}));

	test('checkDesignPlan enforces design-patterns copy rules (rejects overdue 20m) and fails on parts-sheet review hits', () =>
		withTempRepo(async ({ root }) => {
			const overdueElements: Elements = [
				{ id: 'e1', parent: '-', tag: 'main', role: '', label: '', text: '', size: '1440x600', rect: { x: 0, y: 0, width: 1440, height: 600 }, painted: false, trimmed: false },
				{ id: 'e2', parent: 'e1', tag: 'span', role: '', label: '', text: 'overdue 20m', size: '89x20', rect: { x: 935, y: 247, width: 89, height: 20 }, painted: true, trimmed: false }
			];
			const badCopy = await writeMinimalRun({ root, name: 'run-overdue-copy', elements: overdueElements, shared: [] });
			await expect(checkDesignPlan(badCopy.run, badCopy.plan, badCopy.tableText, badCopy.visual)).rejects.toThrow(/Due now|overdue 20m/i);

			const sheetHit = await writeMinimalRun({
				root,
				name: 'run-sheet-hit',
				elements: trackerTabElements,
				shared: [],
				partsSheetReview: {
					passed: false,
					findings: [{ category: 'duplicate-crop', parts: ['Work list', 'ItemList'], reason: 'Work list shows 5 rows of the same ItemList card.' }]
				}
			});
			await expect(checkDesignPlan(sheetHit.run, sheetHit.plan, sheetHit.tableText, sheetHit.visual)).rejects.toThrow(/parts-sheet|Work list/i);
		}));
});

const makeEl = (
	id: string,
	parent: string,
	tag: string,
	spec: { x: number; y: number; width: number; height: number; painted?: boolean; text?: string }
) => ({
	id,
	parent,
	tag,
	role: '',
	label: '',
	text: spec.text ?? '',
	size: `${spec.width}x${spec.height}`,
	rect: { x: spec.x, y: spec.y, width: spec.width, height: spec.height },
	painted: spec.painted ?? false,
	trimmed: false
});

const trackerOverviewElements: Elements = [
	makeEl('e51', '-', 'main', { x: 0, y: 0, width: 1440, height: 600 }),
	makeEl('e61', 'e51', 'ul', { x: 220, y: 114, width: 1220, height: 473 }),
	makeEl('e62', 'e61', 'li', { x: 252, y: 134, width: 219, height: 219, painted: true }),
	makeEl('e63', 'e62', 'span', { x: 269, y: 151, width: 36, height: 36, painted: true, text: 'H' }),
	makeEl('e64', 'e62', 'span', { x: 269, y: 206, width: 185, height: 20, text: 'Harness' }),
	makeEl('e80', 'e61', 'li', { x: 955, y: 134, width: 219, height: 219, painted: true }),
	makeEl('e81', 'e80', 'span', { x: 972, y: 151, width: 36, height: 36, painted: true, text: 'E' }),
	makeEl('e82', 'e80', 'span', { x: 972, y: 206, width: 185, height: 20, text: 'Elan' })
];

describe('4q4cw5 run-q6XRg3: parts-sheet review fails when a list part crops one child of another part', () => {
	test('runPartsSheetReview and partsSheetReviewFault reject Item list cropping single card e80 even if vision passed', () =>
		withTempRepo(async ({ root }) => {
			const [run, replies] = [join(root, 'run-q6XRg3'), join(root, 'replies-q6XRg3')];
			await Promise.all([mkdir(run, { recursive: true }), mkdir(replies, { recursive: true })]);
			await Promise.all(
				['artboard-0.png', 'main-2.png', 'shared-2.png', 'shared-5.png'].map((f) =>
					writeFile(join(run, f), cropPng(240, 120))
				)
			);
			await writeFile(join(run, 'elements.json'), JSON.stringify(trackerOverviewElements));
			await writeFile(
				join(run, 'visual-review.json'),
				JSON.stringify([
					{ name: 'HubTrackerOverviewPage', image: 'artboard-0.png', elementIds: [], verdict: 'OK', model: 'code', reason: 'ok', sha256: 'a' },
					{ name: 'Project list', image: 'main-2.png', elementIds: ['e61'], verdict: 'OK', model: 'code', reason: 'ok', sha256: 'b' },
					{ name: 'Card frame', image: 'shared-2.png', elementIds: ['e62'], verdict: 'OK', model: 'code', reason: 'ok', sha256: 'c' },
					{ name: 'Item list', image: 'shared-5.png', elementIds: ['e80'], verdict: 'fixed', model: 'code', reason: 'ok', sha256: 'd' }
				])
			);
			await writeFile(
				join(replies, 'step-parts-sheet-review-1.json'),
				JSON.stringify({ inputs: { prompt: '' }, measurement: { model: 'haiku', costUsd: 0 }, output: { passed: true, findings: [] } })
			);
			const plan = {
				main: [
					{ name: 'HubTrackerOverviewPage', description: 'Page', image: 'artboard-0.png' },
					{ name: 'Project list', description: 'All project cards', image: 'main-2.png' }
				],
				shared: [
					{ name: 'Card frame', description: 'Card border', usedBy: ['Project list'], decision: 'reuse', designMatch: 'CardFrame', image: 'shared-2.png' },
					{ name: 'Item list', description: 'List container', usedBy: ['Project list'], decision: 'reuse', designMatch: 'ItemList', image: 'shared-5.png' }
				]
			};
			const session = { input: { name: 'HubTrackerOverviewPage', cwd: root, budget: 1, replies }, run, attempts: [] };
			const verdict = await runPartsSheetReview(run, 'HubTrackerOverviewPage', session, plan);
			expect(verdict?.passed).toBe(false);
			expect(verdict?.findings.some((f) => f.category === 'duplicate-crop' && f.parts.includes('Item list'))).toBe(true);
			expect(await partsSheetReviewFault(run, plan)).toMatch(/Item list/i);
		}));
});
