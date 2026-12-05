import { execFileSync } from 'node:child_process';
import { accessSync, constants } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { test } from 'vitest';

test('the executable Gemini quota helper passes its offline regression', () => {
	const helper = new URL('../scripts/gemini-usage', import.meta.url);
	const cosTick = new URL('../scripts/cos-tick', import.meta.url);
	const regression = new URL('./gemini-usage.test.py', import.meta.url);
	accessSync(helper, constants.X_OK);
	accessSync(cosTick, constants.X_OK);
	execFileSync('python3', ['-B', fileURLToPath(regression)], {
		stdio: 'pipe',
		timeout: 10_000
	});
});
