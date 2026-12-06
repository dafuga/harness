import { rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { checkDesignPlan } from '../../../src/commands/development-tooling/build-command/checkDesignPlan';
import { separateMainAndSharedParts } from '../../../src/commands/development-tooling/build-command/mainSharedHygiene';
import { applyPlannedSharedMatches } from '../../../src/commands/development-tooling/build-command/plannedReuseMatch';
import { syncReviewPictures } from '../../../src/commands/development-tooling/build-command/syncPlanPictures';
import type { PlanSections } from '../../../src/commands/development-tooling/build-command/splitPlanParts.types';
import {
	dialogElements,
	runDroppedMainCheck,
	setupDroppedMainFixture
} from '../../support/build-plan-dropped-main-fixture';
import { withTempRepo } from '../../support/temporary';

describe('4817f3 dropped main-0/main-1 picture sync', () => {
	test('dropping duplicate main-0 and main-1 (even with shared-0 name collision) keeps main-2.png and shared-0.png in 1:1 sync', () =>
		withTempRepo(async ({ root }) => {
			const { run, stages, review } = await setupDroppedMainFixture(root, 'run-dup-name', 'Device identity card', false);
			const cleanup = separateMainAndSharedParts(dialogElements, stages, review, 'VaultBackupDialog');
			for (const file of cleanup.removeFiles) await rm(join(run, file), { force: true });

			expect(cleanup.removeFiles).toEqual(['main-0.png', 'main-1.png']);
			expect(stages.main.sections.map((s) => s.name)).toEqual(['Dialog actions']);
			expect(review.pictures.map((p) => p.file)).toEqual(['artboard-0.png', 'main-2.png', 'shared-0.png', 'shared-1.png']);
			expect((await runDroppedMainCheck(run, stages, review)).checked.passed).toBe(true);
		}));

	test('promoting main-0 and dropping main-1 leaves main-2.png in main and aligns review.pictures/visual to [board, ...main, ...shared]', () =>
		withTempRepo(async ({ root }) => {
			const { run, stages, review } = await setupDroppedMainFixture(root, 'run-promote-drop', 'Warning banner', true);
			const cleanup = separateMainAndSharedParts(dialogElements, stages, review, 'VaultBackupDialog');
			for (const mv of cleanup.renameFiles) await rename(join(run, mv.from), join(run, mv.to));
			for (const file of cleanup.removeFiles) await rm(join(run, file), { force: true });

			expect(stages.main.sections.map((s) => s.name)).toEqual(['Dialog actions']);
			expect(review.pictures.map((p) => p.file)).toEqual(['artboard-0.png', 'main-2.png', 'shared-0.png', 'shared-1.png']);
			expect(review.visual.map((v) => v.image)).toEqual(['artboard-0.png', 'main-2.png', 'shared-0.png', 'shared-1.png']);
			expect((await runDroppedMainCheck(run, stages, review)).checked.passed).toBe(true);
		}));

	test('syncReviewPictures prunes stale main-0/main-1 pictures when only main-2 remains', () =>
		withTempRepo(async ({ root }) => {
			const { run, stages, review } = await setupDroppedMainFixture(root, 'run-sync', 'Other card', false);
			stages.main.sections = [stages.main.sections[2]];
			const removed = syncReviewPictures(stages, review);
			for (const file of removed) await rm(join(run, file), { force: true });

			expect(removed).toEqual(['main-0.png', 'main-1.png']);
			expect(review.pictures.map((p) => p.file)).toEqual(['artboard-0.png', 'main-2.png', 'shared-0.png', 'shared-1.png']);
			expect((await runDroppedMainCheck(run, stages, review)).checked.passed).toBe(true);
		}));
});

describe('am9qmv single-use wrapper frame collision', () => {
	test('drops redundant single-use wrapper frame (Card frame usedBy: [Health summary]) sharing exact crop/ids so checkDesignPlan passes', () =>
		withTempRepo(async ({ root }) => {
			const { run, stages, review } = await setupDroppedMainFixture(root, 'run-wrapper-collision', 'Card frame', false);
			stages.main.sections = [
				{ name: 'Health summary', description: 'Shows computer health summary.' },
				stages.main.sections[2]
			];
			stages.shared.components = [
				{
					name: 'Card frame',
					description: 'Reusable card container.',
					usedBy: ['Health summary'],
					decision: 'reuse',
					library: 'CardFrame'
				}
			];
			review.pictures = [
				review.pictures[0],
				{ ...review.pictures[1], name: 'Health summary' },
				review.pictures[3],
				review.pictures[4]
			];
			review.visual = [
				review.visual[0],
				{ ...review.visual[1], name: 'Health summary' },
				review.visual[3],
				review.visual[4]
			];

			const cleanup = separateMainAndSharedParts(dialogElements, stages, review, 'HubComputerDetailDialog');
			for (const file of cleanup.removeFiles) await rm(join(run, file), { force: true });

			expect(cleanup.removeFiles).toEqual(['shared-0.png']);
			expect(stages.main.sections.map((s) => s.name)).toEqual(['Health summary', 'Dialog actions']);
			expect(stages.shared.components.map((c) => c.name)).toEqual([]);
			expect(review.pictures.map((p) => p.file)).toEqual(['artboard-0.png', 'main-0.png', 'main-2.png']);
			expect((await runDroppedMainCheck(run, stages, review)).checked.passed).toBe(true);
		}));
});

describe('4817f3 planned reuse name collision guard', () => {
	test('applyPlannedSharedMatches does not rename a shared part to collide with a layout or page picture name', () => {
		const stages: PlanSections = {
			main: { sections: [{ name: 'Dialog actions', description: 'Footer actions.' }] },
			shared: {
				components: [
					{
						name: 'Backup frame',
						description: 'Dialog frame showing title and close button.',
						usedBy: ['VaultBackupDialog'],
						decision: 'new',
						library: ''
					}
				]
			}
		};
		const review = {
			pictures: [
				{ name: 'VaultBackupDialog', file: 'artboard-0.png' },
				{ name: 'DialogFrame', file: 'layout-0.png' },
				{ name: 'Dialog actions', file: 'main-2.png' },
				{ name: 'Backup frame', file: 'shared-0.png' }
			],
			visual: [
				{ name: 'VaultBackupDialog', image: 'artboard-0.png' },
				{ name: 'DialogFrame', image: 'layout-0.png' },
				{ name: 'Dialog actions', image: 'main-2.png' },
				{ name: 'Backup frame', image: 'shared-0.png' }
			]
		};
		applyPlannedSharedMatches(stages, review, [
			{
				name: 'DialogFrame',
				component: 'DialogFrame',
				owner: 'OtherDialog',
				planFolder: 'output/build-plans/OtherDialog/run-1',
				description: 'Dialog frame with title and close button.',
				children: ['title', 'button']
			}
		]);
		expect(stages.shared.components[0].name).toBe('Backup frame');
		expect(new Set(review.pictures.map((p) => p.name)).size).toBe(review.pictures.length);
	});
});

describe('4817f3 plan picture uniqueness guards', () => {
	test('checkDesignPlan still rejects genuinely missing, orphaned, or duplicate pictures', () =>
		withTempRepo(async ({ root }) => {
			const { run, stages, review } = await setupDroppedMainFixture(root, 'run-guards', 'Other card', false);
			stages.main.sections = [stages.main.sections[2]];
			await expect(runDroppedMainCheck(run, stages, review)).rejects.toThrow('A visual row lacks a unique picture.');

			review.pictures = review.pictures.filter((p) => !['main-0.png', 'main-1.png', 'main-2.png'].includes(p.file));
			review.visual = review.visual.filter((v) => !['main-0.png', 'main-1.png', 'main-2.png'].includes(v.image));
			await expect(runDroppedMainCheck(run, stages, review)).rejects.toThrow('A visual row lacks a unique picture.');

			const dupPlan = {
				pictures: [review.pictures[0], review.pictures[1]],
				main: [
					{ name: 'VaultBackupDialog', image: 'artboard-0.png' },
					{ name: 'Dialog actions', image: 'artboard-0.png' }
				],
				shared: [],
				data: [],
				generation: {
					steps: [{ stage: 'data', costUsd: 0 }, { stage: 'main', costUsd: 0 }, { stage: 'shared', costUsd: 0 }],
					costUsd: 0
				}
			};
			await expect(
				checkDesignPlan(run, dupPlan, 'Non-visual modules\n/artboard-0.png)', [review.visual[0], review.visual[1]])
			).rejects.toThrow('A visual row lacks a unique picture.');
		}));
});
