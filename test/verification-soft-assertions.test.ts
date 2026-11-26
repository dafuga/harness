import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from 'vitest';

/**
 * `expect.soft` bypasses the observing wrapper: the runner counts the assertion but no matcher is
 * recorded, so verification rejects the whole target as incomplete.
 */
test('observed tests make no soft assertions', () => {
	const root = resolve(import.meta.dirname, '..');
	const listed = execFileSync('git', ['ls-files', '-z', '*.test.ts'], {
		cwd: root,
		encoding: 'utf8'
	});
	const offenders = listed.split('\0').filter((path) => {
		if (!path) return false;
		const text = readFileSync(resolve(root, path), 'utf8');
		return /from '[./]*(?:test\/)?verificationExpect'/.test(text) && /\bexpect\.soft\(/.test(text);
	});
	expect(offenders).toEqual([]);
});
