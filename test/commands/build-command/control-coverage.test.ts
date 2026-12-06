import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { mockControlCoveragePlan } from '../../support/build-plan-control-fixture';
import { withTempRepo } from '../../support/temporary';

describe('every visible control maps to a planned shared part', () => {
	test(
		'keeps Notifications explicitly mapped when merged with Backup as a variant',
		() =>
			withTempRepo(async ({ root, git }) => {
				const run = await mockControlCoveragePlan(root, git, 'merged-secondary');
				expect(run.stderr).toContain('MOCK');
				const result = JSON.parse(run.stdout);
				expect(result.generation.costUsd).toBe(0);
				expect(result.shared).toHaveLength(1);
				expect(result.shared[0].description).toContain('Notifications');
				expect(result.shared[0].styleVariants).toHaveLength(1);
				expect(result.shared[0].styleVariants[0].label).toBe('Notifications');
				const planMd = await readFile(join(root, result.imageFolder, 'plan.md'), 'utf8');
				expect(planMd).toContain('156x44');
				expect(planMd).toContain('Style variant');
			}),
		90000
	);

	test(
		'auto-plans unmapped visible controls when Step 3 omits them',
		() =>
			withTempRepo(async ({ root, git }) => {
				const run = await mockControlCoveragePlan(root, git, 'unmapped-buttons');
				expect(run.stderr).toContain('MOCK');
				const result = JSON.parse(run.stdout);
				expect(result.generation.costUsd).toBe(0);
				expect(result.shared).toHaveLength(1);
				expect(result.shared[0].description).toContain('Backup');
				expect(result.shared[0].description).toContain('Notifications');
				expect(result.shared[0].styleVariants).toHaveLength(1);
				expect(result.shared[0].styleVariants[0].label).toBe('Notifications');
			}),
		90000
	);

	test(
		'records a style variant even when primary and secondary buttons share the same size',
		() =>
			withTempRepo(async ({ root, git }) => {
				const run = await mockControlCoveragePlan(root, git, 'same-size-styles');
				expect(run.stderr).toContain('MOCK');
				const result = JSON.parse(run.stdout);
				expect(result.generation.costUsd).toBe(0);
				expect(result.shared).toHaveLength(1);
				expect(result.shared[0].sizeVariants).toBeUndefined();
				expect(result.shared[0].styleVariants).toHaveLength(1);
				expect(result.shared[0].styleVariants[0].label).toBe('Notifications');
				const planMd = await readFile(join(root, result.imageFolder, 'plan.md'), 'utf8');
				expect(planMd).toContain('Style variant');
			}),
		90000
	);
});
