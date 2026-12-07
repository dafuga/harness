import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { dedupeSharedReuseEntries } from '../../../src/commands/development-tooling/build-command/dedupeSharedReuse';
import { duplicatePictureFaults } from '../../../src/commands/development-tooling/build-command/duplicatePartPicture';
import { pngBytes } from '../../../src/commands/development-tooling/build-command/part-tester/pngBytes';
import {
	partsSheetReviewFault,
	runPartsSheetReview
} from '../../../src/commands/development-tooling/build-command/partsSheetReview';
import type {
	PlanSections,
	Review
} from '../../../src/commands/development-tooling/build-command/splitPlanParts.types';
import { withTempRepo } from '../../support/temporary';
import { cropPng } from './planApprovalFixture';

const sharedRow = (name: string, designMatch: string, image: string, usedBy: string[]) => ({
	name,
	description: name,
	usedBy,
	decision: 'reuse',
	designMatch,
	image
});

const gmyyIIPlan = (usedBy: string[]) => ({
	main: [
		['HubComputerDetailDialog', 'artboard-0.png'],
		['Health summary', 'main-0.png'],
		['Resource metrics', 'main-1.png'],
		['Running sessions', 'main-2.png']
	].map(([name, image]) => ({ name, description: name, image })),
	shared: [
		sharedRow('CardFrame', 'CardFrame', 'shared-0.png', usedBy),
		sharedRow('LabelValuePair', 'LabelValuePair', 'shared-1.png', ['Resource metrics'])
	]
});

const dupFinding = (parts: string[]) => ({
	category: 'duplicate-crop',
	parts,
	reason: `Duplicate between ${parts.join(' and ')}.`
});

test('hrgtn4 wb684m: partsSheetReview passes usedBy and exempts multi-use CardFrame wrapper', () =>
	withTempRepo(async ({ root }) => {
		const [run, replies] = [join(root, 'run-GmyyII'), join(root, 'replies-GmyyII')];
		await Promise.all([mkdir(run, { recursive: true }), mkdir(replies, { recursive: true })]);
		await Promise.all([
			writeFile(join(run, 'artboard-0.png'), cropPng(600, 320)),
			writeFile(join(run, 'main-0.png'), cropPng(240, 120)),
			writeFile(join(run, 'main-1.png'), cropPng(260, 140)),
			writeFile(join(run, 'main-2.png'), cropPng(280, 160)),
			writeFile(join(run, 'shared-0.png'), cropPng(240, 120))
		]);
		const reply = {
			inputs: { prompt: '' },
			measurement: { model: 'haiku', costUsd: 0 },
			output: { passed: false, findings: [dupFinding(['Health summary', 'CardFrame'])] }
		};
		await writeFile(join(replies, 'step-parts-sheet-review-1.json'), JSON.stringify(reply));
		const plan = gmyyIIPlan(['Health summary', 'Resource metrics', 'Running sessions']);
		const session = {
			input: { name: 'HubComputerDetailDialog', cwd: root, budget: 1, replies },
			run,
			attempts: []
		};
		expect(await runPartsSheetReview(run, 'HubComputerDetailDialog', session, plan)).toEqual({
			passed: true,
			findings: []
		});
		expect(await partsSheetReviewFault(run, plan)).toBeUndefined();
		const { inputs } = JSON.parse(
			await readFile(join(run, 'step-parts-sheet-review-1.json'), 'utf8')
		) as { inputs: { prompt: string } };
		expect(inputs.prompt).toContain(
			'"usedBy":["Health summary","Resource metrics","Running sessions"]'
		);
		expect(inputs.prompt).toMatch(/shared wrapper frame.*ProjectCard/i);
	}));

test('hrgtn4: partsSheetReviewFault rejects single-use main CardFrame duplicate', () =>
	withTempRepo(async ({ root }) => {
		const run = join(root, 'run-single');
		await mkdir(run, { recursive: true });
		await writeFile(
			join(run, 'parts-sheet-review.json'),
			JSON.stringify({ passed: false, findings: [dupFinding(['Health summary', 'CardFrame'])] })
		);
		expect(await partsSheetReviewFault(run, gmyyIIPlan(['Health summary']))).toMatch(
			/duplicate-crop.*Health summary, CardFrame/i
		);
	}));

function tintedPng(width: number, height: number, blue: number, perturb = false) {
	const data = new Uint8Array(width * height * 4);
	for (let i = 0; i < width * height; i++)
		data.set([(i % width) & 255, (i / width) & 255, blue, 255], i * 4);
	if (perturb) data.set([255, 0, 0, 255], 0);
	return pngBytes({ width, height, data });
}

const mxnIoFPlan = () => ({
	main: [
		{ name: 'HubTrackerOverviewPage', description: 'Page', image: 'artboard-0.png' },
		{ name: 'Project list', description: 'Project cards', image: 'main-0.png' }
	],
	shared: [
		sharedRow('CardFrame', 'CardFrame', 'shared-1.png', ['ProjectCard']),
		{
			name: 'ProjectCard',
			description: 'Repeated project card',
			usedBy: ['Project list'],
			decision: 'new',
			designMatch: null,
			image: 'shared-2.png'
		}
	]
});

async function runMxnIoFSheet(root: string, name: string, png1: Buffer, png2: Buffer) {
	const [run, replies] = [join(root, name), join(root, `replies-${name}`)];
	await Promise.all([mkdir(run, { recursive: true }), mkdir(replies, { recursive: true })]);
	await Promise.all([
		writeFile(join(run, 'artboard-0.png'), tintedPng(600, 320, 40)),
		writeFile(join(run, 'main-0.png'), tintedPng(480, 240, 80)),
		writeFile(join(run, 'shared-1.png'), png1),
		writeFile(join(run, 'shared-2.png'), png2),
		writeFile(
			join(replies, 'step-parts-sheet-review-1.json'),
			JSON.stringify({ inputs: { prompt: '' }, measurement: { model: 'haiku', costUsd: 0 }, output: { passed: true, findings: [] } })
		)
	]);
	const plan = mxnIoFPlan();
	const session = { input: { name: 'HubTrackerOverviewPage', cwd: root, budget: 1, replies }, run, attempts: [] };
	return { verdict: await runPartsSheetReview(run, 'HubTrackerOverviewPage', session, plan), fault: await partsSheetReviewFault(run, plan) };
}

test('y4kq5n run-mxnIoF: partsSheetReview rejects byte-identical and near-identical CardFrame/ProjectCard crops even if vision passed', () =>
	withTempRepo(async ({ root }) => {
		const same = tintedPng(219, 219, 128);
		const exact = await runMxnIoFSheet(root, 'run-mxnIoF', same, same);
		expect(exact.verdict?.passed).toBe(false);
		expect(exact.fault).toMatch(/CardFrame.*ProjectCard|ProjectCard.*CardFrame/i);
		const near = await runMxnIoFSheet(root, 'run-near', same, tintedPng(220, 219, 128, true));
		expect(near.verdict?.passed).toBe(false);
		expect(near.fault).toMatch(/CardFrame.*ProjectCard|ProjectCard.*CardFrame/i);
	}));

test('y4kq5n run-mxnIoF: collapses CardFrame into new ProjectCard composing CardFrame and flags duplicate crop', () => {
	const el = (id: string, parent: string, [x, w, h]: [number, number, number]) => ({
		id, parent, tag: 'div', role: '', label: '', text: '', size: `${w}x${h}`,
		rect: { x, y: 134, width: w, height: h }, painted: true, trimmed: false
	});
	const elements = [el('e61', '-', [220, 1220, 473]), el('e62', 'e61', [252, 219, 219]), el('e63', 'e62', [269, 36, 36])];
	const stages: PlanSections = {
		main: { sections: [{ name: 'Project list', description: 'Cards.' }] },
		shared: {
			components: [
				{ name: 'CardFrame', description: 'Card surface.', usedBy: ['ProjectCard'], decision: 'reuse', library: 'CardFrame' },
				{ name: 'ProjectCard', description: 'Repeated project card.', usedBy: ['Project list'], decision: 'new', library: '' },
				{ name: 'ProjectMonogram', description: 'Initial tile.', usedBy: ['ProjectCard'], decision: 'new', library: '' }
			]
		}
	};
	const ok = { verdict: 'OK', reason: 'ok', separate: false, problem: 'none' as const, priorFailures: [], retries: [] };
	const review: Review = {
		pictures: [
			{ name: 'HubTrackerOverviewPage', file: 'artboard-0.png', x: 0, y: 0, width: 1440, height: 600, sha256: 'a', bytes: Buffer.alloc(0) },
			{ name: 'CardFrame', file: 'shared-1.png', x: 252, y: 134, width: 219, height: 219, sha256: 'same', bytes: Buffer.alloc(0) },
			{ name: 'ProjectCard', file: 'shared-2.png', x: 252, y: 134, width: 219, height: 219, sha256: 'same', bytes: Buffer.alloc(0) },
			{ name: 'ProjectMonogram', file: 'shared-3.png', x: 269, y: 151, width: 36, height: 36, sha256: 'mono', bytes: Buffer.alloc(0) }
		],
		visual: [
			{ name: 'HubTrackerOverviewPage', image: 'artboard-0.png', sha256: 'a', elementIds: [], model: 'code', ...ok },
			{ name: 'CardFrame', image: 'shared-1.png', sha256: 'same', elementIds: ['e62'], model: 'haiku', ...ok },
			{ name: 'ProjectCard', image: 'shared-2.png', sha256: 'same', elementIds: ['e62'], model: 'haiku', ...ok },
			{ name: 'ProjectMonogram', image: 'shared-3.png', sha256: 'mono', elementIds: ['e63'], model: 'haiku', ...ok }
		]
	};
	const faults = duplicatePictureFaults([
		{ name: 'CardFrame', file: 'shared-1.png', x: 252, y: 134, width: 219, height: 219, sha256: 'same', usedBy: ['ProjectCard'], ids: ['e62'] },
		{ name: 'ProjectCard', file: 'shared-2.png', x: 252, y: 134, width: 219, height: 219, sha256: 'same', usedBy: ['Project list'], ids: ['e62'] }
	], elements);
	expect(faults.some((f) => f.part === 'CardFrame' && f.duplicateOf === 'ProjectCard')).toBe(true);
	expect(dedupeSharedReuseEntries(elements, stages, review)).toEqual(['shared-1.png']);
	expect(stages.shared.components.map((c) => c.name)).toEqual(['ProjectCard', 'ProjectMonogram']);
	expect(stages.shared.components[0].description).toMatch(/Composes CardFrame/);
});

async function runTextButtonSheet(root: string, name: string, elements: unknown[], reason: string) {
	const [run, replies] = [join(root, name), join(root, `replies-${name}`)];
	await Promise.all([mkdir(run, { recursive: true }), mkdir(replies, { recursive: true })]);
	const vis = [
		{ name: 'Page', image: 'artboard-0.png', elementIds: [], verdict: 'OK', model: 'code', reason: 'ok', sha256: 'a' },
		{ name: 'Actions', image: 'main-0.png', elementIds: ['e1'], verdict: 'OK', model: 'code', reason: 'ok', sha256: 'b' },
		{ name: 'ActionButton', image: 'shared-0.png', elementIds: ['e10'], verdict: 'OK', model: 'code', reason: 'ok', sha256: 'c' }
	];
	const reply = { inputs: { prompt: '' }, measurement: { model: 'haiku', costUsd: 0 }, output: { passed: false, findings: [{ category: 'part-type', parts: ['ActionButton'], reason }] } };
	await Promise.all([
		writeFile(join(run, 'artboard-0.png'), cropPng(600, 320)),
		writeFile(join(run, 'main-0.png'), cropPng(320, 80)),
		writeFile(join(run, 'shared-0.png'), cropPng(148, 40)),
		writeFile(join(run, 'elements.json'), JSON.stringify(elements)),
		writeFile(join(run, 'visual-review.json'), JSON.stringify(vis)),
		writeFile(join(replies, 'step-parts-sheet-review-1.json'), JSON.stringify(reply))
	]);
	const plan = { main: [{ name: 'Page', description: 'Page', image: 'artboard-0.png' }, { name: 'Actions', description: 'Actions', image: 'main-0.png' }], shared: [sharedRow('ActionButton', 'TextButton', 'shared-0.png', ['Actions'])] };
	const verdict = await runPartsSheetReview(run, 'Page', { input: { name: 'Page', cwd: root, budget: 1, replies }, run, attempts: [] }, plan);
	const { inputs } = JSON.parse(await readFile(join(run, 'step-parts-sheet-review-1.json'), 'utf8')) as { inputs: { prompt: string } };
	return { verdict, fault: await partsSheetReviewFault(run, plan), prompt: inputs.prompt };
}

test('d2vqex #1327: partsSheetReview allows filled ActionButton matched to TextButton but rejects segmented toggle', () =>
	withTempRepo(async ({ root }) => {
		const el = (id: string, parent: string, tag: string, extra: Record<string, unknown>) => ({ id, parent, tag, role: '', label: '', text: '', size: '148x40', rect: { x: 40, y: 80, width: 148, height: 40 }, painted: true, trimmed: false, ...extra });
		const rootEl = el('e1', '-', 'main', { size: '600x320', rect: { x: 0, y: 0, width: 600, height: 320 }, painted: false });
		const filled = await runTextButtonSheet(root, 'run-VvSqkq', [rootEl, el('e10', 'e1', 'button', { text: 'Save changes' })], "The tile renders a solid, filled brown 'Save changes' action button, but the metadata matches it to TextButton, which denotes a flat text-style control.");
		expect(filled.verdict).toEqual({ passed: true, findings: [] });
		expect(filled.fault).toBeUndefined();
		expect(filled.prompt).toMatch(/TextButton.*(?:filled|primary)|(?:filled|primary).*TextButton/i);
		const seg = [rootEl, el('e10', 'e1', 'div', { role: 'tablist' }), el('e11', 'e10', 'div', { role: 'tab', text: 'All' }), el('e12', 'e10', 'div', { role: 'tab', text: 'Active', painted: false })];
		const toggle = await runTextButtonSheet(root, 'run-seg', seg, "The tile renders a segmented toggle ('All' / 'Active'), not a TextButton.");
		expect(toggle.verdict?.passed).toBe(false);
		expect(toggle.fault).toMatch(/part-type.*ActionButton/i);
	}));
