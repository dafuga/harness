import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { duplicatePictureFaults } from '../../../src/commands/development-tooling/build-command/duplicatePartPicture';
import { runPartsSheetReview } from '../../../src/commands/development-tooling/build-command/partsSheetReview';
import { postPlanReview } from '../../../src/commands/development-tooling/build-command/planReviewPost';
import { renderPartsSheet } from '../../../src/commands/development-tooling/build-command/planReviewSheet';
import type { SheetPart } from '../../../src/commands/development-tooling/build-command/planReviewSheet.types';
import { publishedBuildPlan } from '../../../src/commands/development-tooling/build-command/publishedBuildPlan';
import { withTempRepo } from '../../support/temporary';
import { cropPng, fakeTracker, marks, seedPlan } from './planApprovalFixture';

test('renderPartsSheet returns undefined for an empty part list', () => {
	expect(renderPartsSheet('HubListsPage', [])).toBeUndefined();
});

test('renderPartsSheet renders a valid PNG for page, shared, and layout parts with or without crops', () => {
	const png = renderPartsSheet('HubSettingsPage', [
		{ name: 'HubSettingsPage', group: 'page part', action: 'NEW', crop: cropPng(600, 240) },
		{ name: 'Pill', group: 'shared', action: 'reuse', crop: cropPng(160, 60) },
		{ name: 'Action Button', group: 'shared', action: 'adapt', crop: undefined },
		{ name: 'AppShell', group: 'layout', action: 'reuse', crop: cropPng(800, 400) }
	]);
	expect(png).toBeInstanceOf(Buffer);
	expect(png!.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
	expect(png!.readUInt32BE(16)).toBe(644);
	expect(png!.readUInt32BE(20)).toBeGreaterThan(400);
});

test('refuses to post a plan review gate when no parts sheet can be attached', () =>
	withTempRepo(async ({ root, git }) => {
		await seedPlan(root, git, 'HubListsPage');
		const plan = (await publishedBuildPlan(root, 'HubListsPage'))!;
		const calls: string[][] = [];
		await expect(
			postPlanReview(
				root,
				{ ...plan, main: [], shared: [], layout: [] },
				{ marks: marks('HubListsPage'), call: fakeTracker(calls) }
			)
		).rejects.toThrow(/parts sheet/i);
		expect(calls.some((args) => args[0] === 'flag')).toBe(false);
	}));

test('renderPartsSheet falls back safely when part.action is unmapped or undefined at runtime', () => {
	const png = renderPartsSheet('HubTrackerOverviewPage', [
		{
			name: 'CardFrame',
			group: 'shared',
			action: 'reuse-planned' as SheetPart['action'],
			crop: cropPng(160, 60)
		},
		{
			name: 'UnknownBadge',
			group: 'shared',
			action: undefined as unknown as SheetPart['action'],
			crop: cropPng(120, 40)
		}
	]);
	expect(png).toBeInstanceOf(Buffer);
	expect(png!.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
});

const REVIEW_SHEET_FIXTURE = {
	main: [
		{ name: 'HubTrackerOverviewPage', description: 'Page', image: 'artboard-0.png' },
		{ name: 'Project grid', description: 'Main grid', image: 'main-0.png' }
	],
	shared: [
		{
			name: 'CardFrame',
			description: 'Card container',
			decision: 'reuse-planned',
			designMatch: 'CardFrame',
			image: 'shared-0.png'
		},
		{
			name: 'StatusBadge',
			description: 'Status pill',
			decision: 'extend',
			designMatch: 'StatusBadge',
			image: 'shared-1.png'
		},
		{
			name: 'CustomChip',
			description: 'Unmapped decision',
			decision: 'custom-unmapped',
			designMatch: null,
			image: 'shared-2.png'
		}
	],
	layout: [{ name: 'HubShell', description: 'App shell', decision: 'keep', image: 'layout-0.png' }]
};

test('runPartsSheetReview normalizes reuse-planned and unmapped decisions before rendering parts-sheet.png', () =>
	withTempRepo(async ({ root }) => {
		const run = join(root, 'run-vdOcnp');
		const repliesDir = join(root, 'empty-replies');
		await mkdir(run, { recursive: true });
		await mkdir(repliesDir, { recursive: true });
		await writeFile(join(run, 'artboard-0.png'), cropPng(600, 240));
		await writeFile(join(run, 'main-0.png'), cropPng(240, 120));
		await writeFile(join(run, 'shared-0.png'), cropPng(160, 60));
		await writeFile(join(run, 'shared-1.png'), cropPng(160, 60));
		await writeFile(join(run, 'shared-2.png'), cropPng(160, 60));
		await writeFile(join(run, 'layout-0.png'), cropPng(400, 200));

		const verdict = await runPartsSheetReview(
			run,
			'HubTrackerOverviewPage',
			{
				input: { name: 'HubTrackerOverviewPage', cwd: root, budget: 1, replies: repliesDir },
				run,
				attempts: []
			},
			REVIEW_SHEET_FIXTURE
		);

		expect(verdict).toBeUndefined();
		const sheet = await readFile(join(run, 'parts-sheet.png'));
		expect(sheet.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
	}));

const PARENT_CHILD_FIXTURE = {
	main: [
		{ name: 'HubAgentsDialog', description: 'Dialog', image: 'artboard-0.png' },
		{ name: 'Agent roster', description: '6-row agent list', image: 'main-0.png' }
	],
	shared: [
		{
			name: 'SessionCard',
			description: 'Single agent row',
			decision: 'reuse',
			designMatch: 'SessionCard',
			image: 'shared-0.png'
		}
	]
};

test('runPartsSheetReview prompt allows parent page sections composing smaller shared child components while still flagging same-element duplicates', () =>
	withTempRepo(async ({ root }) => {
		const run = join(root, 'run-parent-child');
		const repliesDir = join(root, 'replies-parent-child');
		await mkdir(run, { recursive: true });
		await mkdir(repliesDir, { recursive: true });
		await writeFile(join(run, 'artboard-0.png'), cropPng(600, 320));
		await writeFile(join(run, 'main-0.png'), cropPng(320, 240));
		await writeFile(join(run, 'shared-0.png'), cropPng(300, 48));
		await writeFile(
			join(repliesDir, 'step-parts-sheet-review-1.json'),
			JSON.stringify({
				inputs: { prompt: '' },
				measurement: { model: 'haiku', costUsd: 0 },
				output: { passed: true, findings: [] }
			})
		);

		const verdict = await runPartsSheetReview(
			run,
			'HubAgentsDialog',
			{
				input: { name: 'HubAgentsDialog', cwd: root, budget: 1, replies: repliesDir },
				run,
				attempts: []
			},
			PARENT_CHILD_FIXTURE
		);
		expect(verdict).toEqual({ passed: true, findings: [] });

		const recorded = JSON.parse(
			await readFile(join(run, 'step-parts-sheet-review-1.json'), 'utf8')
		) as {
			inputs: { prompt: string };
		};
		const { prompt } = recorded.inputs;
		expect(prompt).not.toMatch(/overlapping\/contained crops|rule 7:\s*NEW collection/i);
		expect(prompt).toMatch(/DO NOT flag.*parent-section composition/i);
		expect(prompt).toMatch(/larger page part.*smaller shared child/i);
		expect(prompt).toMatch(/same whole element\/container/i);
		expect(prompt).toMatch(/Work list/i);
		expect(prompt).toMatch(/Capacity status == Card frame/i);
		expect(prompt).toMatch(/SessionCard selected row/i);
		expect(prompt).toMatch(/Due now.*DO NOT flag.*rule-7.*already-approved design.*match:\s*null/i);
	}));

test('duplicatePictureFaults allows parent page sections composing smaller shared child components', () => {
	expect(
		duplicatePictureFaults([
			{
				name: 'Agent roster',
				file: 'main-0.png',
				x: 32,
				y: 120,
				width: 560,
				height: 480,
				sha256: 'six-rows'
			},
			{
				name: 'SessionCard',
				file: 'shared-0.png',
				x: 40,
				y: 132,
				width: 544,
				height: 72,
				sha256: 'one-row',
				usedBy: ['Agent roster']
			}
		])
	).toEqual([]);
	expect(
		duplicatePictureFaults([
			{
				name: 'Logo and title',
				file: 'main-0.png',
				x: 480,
				y: 180,
				width: 480,
				height: 120,
				sha256: 'logo-heading'
			},
			{
				name: 'PageHeaderMark',
				file: 'shared-0.png',
				x: 696,
				y: 184,
				width: 48,
				height: 48,
				sha256: 'logo-icon',
				usedBy: ['Logo and title']
			}
		])
	).toEqual([]);
});
