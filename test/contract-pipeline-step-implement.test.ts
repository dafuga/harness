import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { loadFrozen, saveFrozen } from '../scripts/contract-pipeline/stepFrozen';
import { importLines, unresolvedImports } from '../scripts/contract-pipeline/stepImports';
import { templateFor, templates } from '../scripts/contract-pipeline/stepTemplates';

const directories: string[] = [];
afterEach(() => {
	for (const directory of directories.splice(0))
		rmSync(directory, { recursive: true, force: true });
});

test('frozen contract tests are read back exactly as a build on the existing code left them', () => {
	const directory = mkdtempSync(join(tmpdir(), 'harness-frozen-'));
	directories.push(directory);
	const frozen = { source: 'test("a #a", () => {});\n', proven: ['a #a'] };
	saveFrozen(directory, 'remote.service.sample', frozen);
	expect(loadFrozen(directory, 'remote.service.sample')).toEqual(frozen);
	expect(loadFrozen(directory, 'remote.service.other')).toBeUndefined();
	expect(loadFrozen(undefined, 'remote.service.sample')).toBeUndefined();
});

test('each kind of module file starts from its own template', () => {
	expect(templateFor('src/models/Run.types.ts')).toBe('types');
	expect(templateFor('src/services/PairingError.ts')).toBe('error');
	expect(templateFor('src/components/NavBar.svelte')).toBe('component');
	expect(templateFor('src/routes/+page.svelte', 'hub.page.home')).toBe('page');
	expect(templateFor('src/routes/api/+server.ts', 'hub.endpoint.api')).toBe('endpoint');
	expect(templateFor('src/lib/session.svelte.ts', 'hub.store.session')).toBe('store');
	expect(templateFor('src/services/PairingService.ts', 'remote.service.pairing')).toBe('class');
	expect(templateFor('src/adapters/Disk.ts', 'cli.adapter.disk')).toBe('class');
	expect(templateFor('src/run.ts', 'cli.script.run')).toBe('script');
	expect(templateFor('src/limits.ts', 'cli.config.limits')).toBe('config');
	expect(templateFor('src/parse.ts', 'cli.function.parse')).toBe('function');
	expect(templateFor('src/check.ts', 'cli.validator.check')).toBe('function');
	for (const shape of Object.values(templates)) expect(shape.length).toBeGreaterThan(40);
});

test('a written file is refused an import path that names no file', () => {
	const file = 'scripts/contract-pipeline/stepImplement.ts';
	const good = "import { templateFor } from './stepTemplates';\nimport { z } from 'zod';";
	expect(importLines('\timport type { A,\n\tB } from "./x";\nconst a = 1;')).toEqual([
		'import type { A, B } from "./x";'
	]);
	expect(unresolvedImports(process.cwd(), file, good)).toEqual([]);
	expect(
		unresolvedImports(process.cwd(), file, good + "\nimport x from '../nowhere/Invented';")
	).toEqual(['../nowhere/Invented']);
	const desktop = 'packages/desktop/src/components/projects-sessions/nav-bar/NavBar.svelte';
	expect(
		unresolvedImports(
			process.cwd(),
			desktop,
			"import A from '$shared/BrandMark.svelte';\nimport B from '$shared/Invented.svelte';\nimport { resolve } from '$app/paths';"
		)
	).toEqual(['$shared/Invented.svelte']);
});
