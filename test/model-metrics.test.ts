import { execFileSync } from 'node:child_process';
import { accessSync, constants } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { test } from 'vitest';

test('the executable model metrics helper passes its offline regression', () => {
	const helper = new URL('../scripts/model-metrics', import.meta.url);
	const regression = new URL('./model-metrics.test.py', import.meta.url);
	accessSync(helper, constants.X_OK);
	execFileSync('python3', [fileURLToPath(regression)], {
		stdio: 'pipe',
		timeout: 10_000
	});
});
