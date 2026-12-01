import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { loadFrozen, saveFrozen } from '../scripts/contract-pipeline/stepFrozen';
import { templateFor } from '../scripts/contract-pipeline/stepImplement';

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
	expect(templateFor('src/services/PairingService.ts')).toBe('code');
});
