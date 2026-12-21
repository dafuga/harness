import { readFileSync, readdirSync } from 'node:fs';
import { expect, test } from 'vitest';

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
	expect(workflow).not.toMatch(
		/continue-on-error|matrix:|--part|bun run check|--release|secrets\.|allow[-_]failure/
	);
});

test('CI scopes previous greens to the source repository, event, branch and ancestry', () => {
	for (const text of [
		'status=success',
		'branch="$BRANCH"',
		'event="$GITHUB_EVENT_NAME"',
		'.head_repository.full_name == $source',
		'git merge-base --is-ancestor',
		'args=(--full)',
		'args=(--base "$LAST_TESTED")',
		'inputs.release == true'
	])
		expect(workflow).toContain(text);
	expect(workflow.indexOf('GH_TOKEN:')).toBeLessThan(workflow.indexOf('bun install'));
});
