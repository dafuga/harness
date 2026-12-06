import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { runHubWorkFixturePlan } from '../../support/build-plan-hub-work-fixture';
import { withTempRepo } from '../../support/temporary';

interface PlannedMainRow {
	name: string;
	description: string;
	image: string;
}

interface PlannedSharedRow {
	name: string;
	description: string;
	decision: string;
	designMatch: string | null;
	usedBy?: string[];
	styleVariants?: { label?: string; style: string }[];
}

function assertNoDuplicateWorkList(main: PlannedMainRow[], shared: PlannedSharedRow[]) {
	expect(main.map((m) => m.name)).not.toContain('Work list');
	const itemList = shared.find((p) => p.name === 'ItemList');
	expect(itemList).toBeDefined();
	expect(itemList?.usedBy).not.toContain('Work list');
	const row = shared.find((p) => p.name === 'CanvasListRow');
	expect(row?.usedBy).toContain('ItemList');
}

function assertSingleSegmentedControl(shared: PlannedSharedRow[]) {
	const segmented = shared.find(
		(p) => /segmented/i.test(p.name) || /soonest first/i.test(p.description)
	);
	expect(segmented).toBeDefined();
	expect(segmented?.name).not.toMatch(/^TextButton$/i);
	expect(segmented?.designMatch).not.toBe('TextButton');
	const dupOptionBtn = shared.filter(
		(p) => /soonest first|by project/i.test(p.description) || /textbutton button/i.test(p.name)
	);
	expect(dupOptionBtn).toHaveLength(1);
}

function assertDayChipMergedIntoStatusBadge(shared: PlannedSharedRow[]) {
	expect(shared.some((p) => /^DayChip$/i.test(p.name))).toBe(false);
	const badge = shared.find((p) => p.name === 'StatusBadge');
	expect(badge).toBeDefined();
	expect(badge?.decision).toBe('reuse');
	expect(badge?.designMatch).toBe('StatusBadge');
	const hasNeutral = badge?.styleVariants?.some(
		(v) => v.label === 'Mon' || v.style.includes('227, 230, 234')
	);
	expect(hasNeutral).toBe(true);
}

describe('ej7yym HubWorkDialog (run-y3ZkV2): dedupe Work list, segmented control, and DayChip', () => {
	test('drops Work list duplicate, plans segmented control once, and merges DayChip into StatusBadge', () =>
		withTempRepo(async ({ root, git }) => {
			const run = await runHubWorkFixturePlan(root, git);
			expect(run.stderr).toContain('MOCK');
			expect(run.exitCode, run.stderr).toBe(0);
			const result = JSON.parse(run.stdout) as {
				imageFolder: string;
				main: PlannedMainRow[];
				shared: PlannedSharedRow[];
			};
			assertNoDuplicateWorkList(result.main, result.shared);
			assertSingleSegmentedControl(result.shared);
			assertDayChipMergedIntoStatusBadge(result.shared);
			const check = JSON.parse(await readFile(join(root, result.imageFolder, 'check.json'), 'utf8'));
			expect(check.passed).toBe(true);
			const sheetReview = JSON.parse(
				await readFile(join(root, result.imageFolder, 'parts-sheet-review.json'), 'utf8')
			);
			expect(sheetReview.passed).toBe(true);
		}), 90000);
});
