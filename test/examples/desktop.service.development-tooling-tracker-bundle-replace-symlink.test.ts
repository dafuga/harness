import { test } from 'vitest';
import { readdirSync } from 'node:fs';
import { rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	inspectLink,
	replaceSymlink
} from '../../packages/desktop/src/services/development-tooling/tracker-bundle/replaceSymlink';
import { createTempDirectory } from '../support/temporary';

const unitId = 'desktop.service.development-tooling-tracker-bundle-replace-symlink';
const symbol = 'replaceSymlink';
const evidence = 'examples-cases';

/** Reports whether a call returned undefined, as a presence check that JSON can hold. */
function returnedNothing(value: unknown): { returnedUndefined: boolean } {
	return { returnedUndefined: value === undefined };
}

test('Creates the link and its parent folders', async () => {
	const dir = await createTempDirectory('replace-symlink-');
	try {
		const path = join(dir, 'nested', 'current');
		const returned = await replaceSymlink(path, '/target/one');
		const link = await inspectLink(path);
		expect(link).toEqual({ kind: 'link', target: '/target/one' });
		expect(returned).toBeUndefined();
		recordExampleCases(
			{
				unitId,
				symbol,
				state: 'creates-link-and-parent-folders',
				evidence,
				file: 'creates-link-and-parent-folders.json'
			},
			[
				{
					name: 'replaceSymlink: new link under missing folders',
					input: { path: 'nested/current', target: '/target/one' },
					output: returnedNothing(returned)
				},
				{
					name: 'inspectLink: the created link',
					input: { path: 'nested/current' },
					output: link
				}
			]
		);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

test('Replaces an existing link with the new target', async () => {
	const dir = await createTempDirectory('replace-symlink-');
	try {
		const path = join(dir, 'nested', 'current');
		await replaceSymlink(path, '/target/one');
		const returned = await replaceSymlink(path, '/target/two');
		const link = await inspectLink(path);
		const entries = readdirSync(join(dir, 'nested'));
		expect(link).toEqual({ kind: 'link', target: '/target/two' });
		expect(entries).toEqual(['current']);
		expect(returned).toBeUndefined();
		recordExampleCases(
			{
				unitId,
				symbol,
				state: 'replaces-existing-link-target',
				evidence,
				file: 'replaces-existing-link-target.json'
			},
			[
				{
					name: 'replaceSymlink: retarget the existing link',
					input: { path: 'nested/current', target: '/target/two' },
					output: returnedNothing(returned)
				},
				{
					name: 'inspectLink: retargeted link',
					input: { path: 'nested/current' },
					output: link
				},
				{
					name: 'readdirSync: folder after replacement',
					input: { folder: 'nested' },
					output: entries
				}
			]
		);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

test('inspectLink reports a missing path as absent and a regular file as other', async () => {
	const dir = await createTempDirectory('replace-symlink-');
	try {
		await writeFile(join(dir, 'plain.txt'), 'text');
		const missing = await inspectLink(join(dir, 'missing'));
		const plain = await inspectLink(join(dir, 'plain.txt'));
		expect(missing).toEqual({ kind: 'absent' });
		expect(plain).toEqual({ kind: 'other' });
		recordExampleCases(
			{
				unitId,
				symbol,
				state: 'inspect-reports-absent-and-other',
				evidence,
				file: 'inspect-reports-absent-and-other.json'
			},
			[
				{
					name: 'inspectLink: missing path',
					input: { path: 'missing' },
					output: missing
				},
				{
					name: 'inspectLink: regular file',
					input: { path: 'plain.txt' },
					output: plain
				}
			]
		);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});
