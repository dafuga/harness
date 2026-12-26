import { readFileSync, readdirSync } from 'node:fs';
import { expect, test } from 'vitest';
import { mib, resourceConfigSchema } from '../src/core/execution-runtimes/resourceTypes';
import { contextLimit } from '../scripts/shared-checks/checkUnitCapacity';
import { unitWorkerBudget } from '../scripts/shared-checks/checkUnitWorkers';
import { snapshot } from './support/resourceFixture';

const workflow = readFileSync('.github/workflows/harness-verify.yml', 'utf8');
test('the exact head runs through units without a legacy full check matrix', () => {
	expect(readdirSync('.github/workflows').sort()).toEqual([
		'harness-evidence.yml',
		'harness-verify.yml'
	]);
	for (const text of [
		'ubuntu-latest',
		'persist-credentials: false',
		'fetch-depth: 0',
		'bun install --frozen-lockfile',
		'install --with-deps chromium',
		'test "$(git rev-parse HEAD)" = "$COMMIT"',
		'test units --commit "$COMMIT" --json',
		'harness-unit-results'
	])
		expect(workflow).toContain(text);
	// Both small selections and distributed shards encode real video fixtures.
	const [select, shard] = workflow.split('  cli_0: &shard');
	expect(select.split('test units --commit')[0]).toContain(
		'- &ffmpeg\n        if: *assigned\n        run: sudo apt-get update && sudo apt-get install -y --no-install-recommends ffmpeg'
	);
	expect(shard.split('test units --commit')[0]).toContain('- *ffmpeg');
	expect(workflow).not.toMatch(
		/continue-on-error|matrix:|--part|bun run check|--release|secrets\.|allow[-_]failure/
	);
});

test('CI scopes previous greens to the source repository, event, branch and ancestry', () => {
	for (const text of [
		'status=success',
		'branch="$BRANCH"',
		'event="$GITHUB_EVENT_NAME"',
		'branch="$BASE_BRANCH" -f event=push',
		'.head_repository.full_name == $source',
		'git merge-base --is-ancestor',
		'git merge-base "$BASE_SHA" HEAD',
		'args=(--full)',
		'args=(--base "$LAST_TESTED")',
		'args=(--base "$MERGE_BASE")',
		'inputs.release == true'
	])
		expect(workflow).toContain(text);
	expect(workflow.indexOf('GH_TOKEN:')).toBeLessThan(workflow.indexOf('bun install'));
});

test('dedicated CI runners use available workers and browser contexts instead of the laptop floor', () => {
	const config = resourceConfigSchema.parse({});
	const runner4 = snapshot({
		usableCores: 4,
		logicalCores: 4,
		cpuAvailableCores: 4,
		memoryTotalBytes: 16_384 * mib,
		memoryAvailableBytes: 12_288 * mib
	});
	expect(unitWorkerBudget(runner4, config)).toBe(1);
	expect(unitWorkerBudget(runner4, config, undefined, true)).toBe(4);
	expect(
		unitWorkerBudget({ ...runner4, memoryAvailableBytes: 5_120 * mib }, config, undefined, true)
	).toBe(1);
	const gb = 1024 ** 3;
	expect(contextLimit(5 * gb, 7 * gb, 2)).toBe(1);
	expect(contextLimit(5 * gb, 7 * gb, 2, true)).toBe(2);
});
