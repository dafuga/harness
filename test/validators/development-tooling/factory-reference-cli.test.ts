import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { runHarness } from '../../support/cli';
import { withTempDir } from '../../support/temporary';

function writeJson(root: string, rel: string, value: unknown): void {
	const full = join(root, rel);
	mkdirSync(join(full, '..'), { recursive: true });
	writeFileSync(full, JSON.stringify(value, null, 2));
}

test(
	'harness plan fails early and build check-factories exits non-zero on invalid factory refs',
	() =>
		withTempDir('factory-ref-cli-', async (root) => {
			writeJson(root, 'designs/pages/DemoPage.json', {
				name: 'DemoPage',
				factoriesUsed: { shared: ['DoesNotExistFactory'] }
			});
			const planRun = await runHarness(
				['plan', 'ui', 'DemoPage', '--mock', '--item', 't1'],
				root,
				false
			);
			expect(planRun.exitCode).not.toBe(0);
			expect(planRun.stderr + planRun.stdout).toContain('DoesNotExistFactory');
			const buildRun = await runHarness(
				['build', 'ui', 'DemoPage', '--mock', '--item', 't1'],
				root,
				false
			);
			expect(buildRun.exitCode).not.toBe(0);
			expect(buildRun.stderr + buildRun.stdout).toContain('DoesNotExistFactory');
			const checkRun = await runHarness(['build', 'check-factories'], root, false);
			expect(checkRun.exitCode).not.toBe(0);
			expect(checkRun.stdout).toContain('missing-factory');
		}),
	60_000
);
