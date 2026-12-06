import { access, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { elementBoxes } from '../../../src/commands/development-tooling/build-command/designCropCandidates';
import { paddedCropBoxes } from '../../../src/commands/development-tooling/build-command/paddedCropBoxes';
import { planReviewTable } from '../../../src/commands/development-tooling/build-command/planReviewTable';
import { oneInstance } from '../../../src/commands/development-tooling/build-command/sharedPartCrop';
import type { Elements } from '../../../src/commands/development-tooling/build-command/designCropCandidates.types';
import { withTempRepo } from '../../support/temporary';
import { mockUnionPillPlan } from '../../support/build-plan-union-fixture';
import { mockSizeVariantPlan } from '../../support/build-plan-variant-fixture';
import { marks, planResult } from './planApprovalFixture';
import { framedList, listBoard, spacedCards } from './sharedRowFixture';

/** The picture box of one picked element, with its free space, as the plan cuts it. */
const cut = (elements: Elements, id: string) =>
	paddedCropBoxes(elements, elementBoxes(elements, [id]), listBoard)[0];
const rect = (elements: Elements, id: string) => elements.find((e) => e.id === id)!.rect;

describe('the instance a repeated shared part is cut from', () => {
	test('a row picked under the top border of its framed list gives way to a row clear of the frame', () => {
		// Task Detail, 4 Dec: the model picked the first of four rows, the only one whose box holds
		// the list's top border and round corners; the tester read them as the row's own frame.
		expect(oneInstance(framedList(), { ids: ['row1'] })).toEqual(['row2']);
	});

	test('the last row, above the bottom border and corners, gives way too', () => {
		expect(oneInstance(framedList(), { ids: ['row4'] })).toEqual(['row2']);
	});

	test('a row already clear of the frame is kept as picked', () => {
		expect(oneInstance(framedList(), { ids: ['row3'] })).toEqual(['row3']);
	});

	test('with one instance only, or none clear of the frame, the pick is kept', () => {
		expect(oneInstance(framedList(1), { ids: ['row1'] })).toEqual(['row1']);
		expect(oneInstance(framedList(2), { ids: ['row1'] })).toEqual(['row1']);
	});

	test('a neighbour that holds other elements is no instance of the picked one', () => {
		const chipless = framedList(4, [true, false, false, true]);
		expect(oneInstance(chipless, { ids: ['row1'] })).toEqual(['row1']);
	});

	test('several picked elements are cut as picked', () => {
		expect(oneInstance(framedList(), { ids: ['title1', 'chip1'] })).toEqual(['title1', 'chip1']);
	});
});

describe('the free space around one instance of a repeated part', () => {
	test('reaches into no neighbouring instance: a row is cut at its own box', () => {
		// The row above draws its line in the pixel row just over this one, and the row below
		// starts in this one's last: four pixels of either would show in the picture as a frame.
		const elements = framedList();
		expect(cut(elements, 'row2')).toEqual(rect(elements, 'row2'));
		expect(cut(elements, 'row1')).toEqual(rect(elements, 'row1'));
	});

	test('is kept where the instances lie apart', () => {
		const elements = spacedCards();
		const { x, y, width, height } = rect(elements, 'card2');
		expect(cut(elements, 'card2')).toEqual({
			x: x - 4,
			y: y - 4,
			width: width + 8,
			height: height + 8
		});
	});

	test('is kept around a part that repeats nothing', () => {
		const elements = framedList();
		const { x, y, width, height } = rect(elements, 'chip1');
		expect(cut(elements, 'chip1')).toEqual({
			x: x - 4,
			y: y - 4,
			width: width + 8,
			height: height + 8
		});
	});
});

type PlannedShared = {
	name: string;
	usedBy: string[];
	image: string;
	decision: string;
	sizeVariants?: {
		size: string;
		width: number;
		height: number;
		elementId: string;
		usedBy: string[];
	}[];
};

async function expectTwoSizeButtonPlan(
	root: string,
	run: { stdout: string; stderr: string },
	expectedShared: string[]
) {
	expect(run.stderr).toContain('MOCK');
	const result = JSON.parse(run.stdout);
	expect(result.generation.costUsd).toBe(0);
	const shared: PlannedShared[] = result.shared;
	expect(shared.map((p) => p.name)).toEqual(expectedShared);
	expect(shared[1].usedBy).toEqual(['Hero form', 'Row actions']);
	expect(shared[1].sizeVariants).toEqual([
		{ size: '80x28', width: 80, height: 28, elementId: 'e7', usedBy: ['Row actions'] }
	]);
	const file = (name: string) => join(root, result.imageFolder, name);
	const check = JSON.parse(await readFile(file('check.json'), 'utf8'));
	expect(check).toMatchObject({ passed: true, shared: 2, pictures: 5 });
	return file;
}

describe('one control drawn at several sizes becomes one shared part with a size variant', () => {
	test(
		'merges two shared proposals for one control at two sizes into one part named once',
		() =>
			withTempRepo(async ({ root, git }) => {
				const run = await mockSizeVariantPlan(root, git, 'two-shared-buttons');
				const file = await expectTwoSizeButtonPlan(root, run, ['Text input', 'Primary button']);
				const planMd = await readFile(file('plan.md'), 'utf8');
				expect(planMd).toContain('Primary button');
				expect(planMd).toContain('80x28');
				expect(planMd).not.toContain('Compact button');
			}),
		90000
	);

	test(
		'records the size variant when one shared proposal already names the control once',
		() =>
			withTempRepo(async ({ root, git }) => {
				const run = await mockSizeVariantPlan(root, git, 'one-shared-button');
				await expectTwoSizeButtonPlan(root, run, ['Text input', 'Action button']);
			}),
		90000
	);

	test(
		'reuses one split control across sections when sizes differ instead of creating two shared parts',
		() =>
			withTempRepo(async ({ root, git }) => {
				const run = await mockSizeVariantPlan(root, git, 'split-sections');
				await expectTwoSizeButtonPlan(root, run, ['Hero form input', 'Hero form button']);
			}),
		90000
	);

	test('shows size variants in the plan review table while keeping the part named once', () => {
		const base = planResult('HubListsPage');
		const table = planReviewTable(
			{
				...base,
				shared: [
					{
						...base.shared[0],
						sizeVariants: [
							{ size: '80x28', width: 80, height: 28, elementId: 'e7', usedBy: ['Header'] }
						]
					}
				]
			},
			marks('HubListsPage')
		);
		expect(table.markdown).toContain('Reuse Pill (existing) (size variant: 80x28)');
		expect(table.markdown.match(/\| Pill \|/g)?.length).toBe(1);
	});
});

describe('repeated instances of a shared part inside other parts', () => {
	test(
		'drops a page section spanning repeated StatusPills inside ComputerCards and removes it from StatusPill usedBy',
		() =>
			withTempRepo(async ({ root, git }) => {
				const run = await mockUnionPillPlan(root, git);
				expect(run.stderr).toContain('MOCK');
				const result = JSON.parse(run.stdout);
				expect(result.generation.costUsd).toBe(0);
				const mainNames: string[] = result.main.map((p: { name: string }) => p.name);
				expect(mainNames).toEqual(['ExamplePage', 'Vault header', 'Trusted computers list']);
				const statusPill = result.shared.find((p: PlannedShared) => p.name === 'Status pill');
				expect(statusPill?.usedBy).toEqual(['Computer card', 'Vault header']);
				const file = (name: string) => join(root, result.imageFolder, name);
				const check = JSON.parse(await readFile(file('check.json'), 'utf8'));
				expect(check).toMatchObject({ passed: true, main: 3, shared: 4, pictures: 7 });
				const planMd = await readFile(file('plan.md'), 'utf8');
				expect(planMd).not.toContain('Connection status badge');
				await expect(access(file('main-2.png'))).rejects.toThrow();
			}),
		90000
	);
});
