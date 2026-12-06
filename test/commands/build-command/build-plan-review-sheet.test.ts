import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from 'vitest';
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
