import { expect, test } from 'vitest';
import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import config from '../harness.verify.json';

const shellConfig = '--config src/configs/development-tooling/shellPlaywrightConfig.ts';

// The default Reports Playwright config ignores shell specs, so a raw run of one finds no tests.
test('every Reports explorer shell spec is planned under the shell Playwright config', () => {
	const e2e = resolve(import.meta.dirname, '../packages/reports/tests/e2e');
	const specs = readdirSync(e2e, { recursive: true, encoding: 'utf8' })
		.filter((file) => /(?:^|\/)explorer-shell[^/]*\.spec\.ts$/.test(file))
		.map((file) => `packages/reports/tests/e2e/${file}`);
	const unplanned = specs.filter(
		(path) => !config.checks.some((c) => c.path === path && c.command?.includes(shellConfig))
	);
	expect(specs.length).toBeGreaterThan(0);
	expect(unplanned).toEqual([]);
});
