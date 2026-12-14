import { execFileSync } from 'node:child_process';
import { accessSync, constants } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { test } from 'vitest';

test('the executable Claude quota helper passes its offline regression', () => {
	const helper = new URL('../scripts/claude-usage', import.meta.url);
	const regression = new URL('./claude-usage.test.py', import.meta.url);
	accessSync(helper, constants.X_OK);
	execFileSync('python3', [fileURLToPath(regression)], {
		stdio: 'pipe',
		timeout: 10_000
	});
});
