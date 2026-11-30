import { readdirSync, statSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { withTempDir } from '../support/temporary';
import type { XDigestState } from '../../src/core/agents-providers/xDigest.types';
import { ExpectedCliError } from '../../src/core/development-tooling/errors';
import { XDigestStateRepository } from '../../src/repositories/agents-providers/XDigestStateRepository';

const meta = (state: string) => ({
	unitId: 'repository.agents-providers-xdigest-state',
	symbol: 'XDigestStateRepository',
	state,
	evidence: 'examples-cases',
	file: `${state}.json`
});

const firstRun: XDigestState = { version: 1, seen: [] };

/** Returns what an action throws or rejects with, or undefined when it completes. */
async function caught(action: () => unknown): Promise<unknown> {
	try {
		await action();
		return undefined;
	} catch (error) {
		return error;
	}
}

/** A JSON-serializable summary of an error, or null when the value is not an error. */
function summary(error: unknown): { name: string; message: string; code?: string } | null {
	if (!(error instanceof Error)) return null;
	const code = (error as { code?: unknown }).code;
	return typeof code === 'string'
		? { name: error.name, message: error.message, code }
		: { name: error.name, message: error.message };
}

test('Refuses a relative X digest state path at construction', async () => {
	await withTempDir('xdigest-state-relative-', async () => {
		const relative = await caught(() => new XDigestStateRepository('state.json'));

		expect(relative).toBeInstanceOf(TypeError);
		expect(summary(relative)?.message).toBe('The X digest state requires an absolute path.');
		recordExampleCases(meta('relative-path-rejected'), [
			{
				name: 'relative path is refused before any file is read',
				input: { path: 'state.json' },
				error: summary(relative)
			}
		]);
	});
});

test('Loads an empty first-run state when the file is missing', async () => {
	await withTempDir('xdigest-state-first-run-', async (root) => {
		const loaded = await new XDigestStateRepository(join(root, 'none.json')).load();

		expect(loaded).toStrictEqual(firstRun);
		recordExampleCases(meta('missing-file-first-run'), [
			{
				name: 'missing none.json loads the first-run state',
				input: { file: 'none.json', present: false },
				output: loaded
			}
		]);
	});
});

test('Saves owner-only folders and file, then loads the same state back', async () => {
	await withTempDir('xdigest-state-roundtrip-', async (root) => {
		const path = join(root, 'nested', 'state.json');
		const nested = join(root, 'nested');
		const state: XDigestState = { version: 1, seen: ['1', '2'], lastQueuedDay: '2026-01-02' };
		const repository = new XDigestStateRepository(path);

		await repository.save(state);
		const text = await readFile(path, 'utf8');
		const fileMode = statSync(path).mode & 0o777;
		const dirMode = statSync(nested).mode & 0o777;
		const entries = readdirSync(nested);
		const loaded = await repository.load();

		expect(text).toBe(JSON.stringify(state) + '\n');
		expect(fileMode).toBe(0o600);
		expect(dirMode).toBe(0o700);
		expect(entries).toEqual(['state.json']);
		expect(loaded).toEqual(state);

		const next: XDigestState = { version: 1, seen: ['3'] };
		await repository.save(next);
		const overwritten = await repository.load();
		expect(overwritten).toEqual(next);

		recordExampleCases(meta('save-owner-only-roundtrip'), [
			{
				name: 'first save writes owner-only file and folder with exact JSON text',
				input: { path: 'nested/state.json', state },
				output: { text, fileMode: '0600', dirMode: '0700', entries, loaded }
			},
			{
				name: 'second save overwrites the file',
				input: { path: 'nested/state.json', state: next },
				output: overwritten
			}
		]);
	});
});

test('Refuses files with an unknown version or shape', async () => {
	await withTempDir('xdigest-state-format-', async (root) => {
		const path = join(root, 'state.json');
		const repository = new XDigestStateRepository(path);
		const badVersion = '{"version":2,"seen":[]}';
		const badShape = '{"version":1,"seen":"x"}';

		await writeFile(path, badVersion);
		const versionError = await caught(() => repository.load());
		await writeFile(path, badShape);
		const shapeError = await caught(() => repository.load());

		expect(versionError).toBeInstanceOf(ExpectedCliError);
		expect(shapeError).toBeInstanceOf(ExpectedCliError);
		expect(summary(versionError)?.message).toBe('The X digest state file has an unknown format.');
		expect(summary(shapeError)?.message).toBe('The X digest state file has an unknown format.');
		recordExampleCases(meta('unknown-format-rejected'), [
			{
				name: 'wrong version is rejected',
				input: { text: badVersion },
				error: summary(versionError)
			},
			{
				name: 'non-array seen is rejected',
				input: { text: badShape },
				error: summary(shapeError)
			}
		]);
	});
});

test('Rejects corrupt or unreadable state instead of resetting it', async () => {
	await withTempDir('xdigest-state-unreadable-', async (root) => {
		const corruptPath = join(root, 'corrupt.json');
		const directoryPath = join(root, 'directory.json');
		await writeFile(corruptPath, '{oops');
		await mkdir(directoryPath);

		const corrupt = await caught(() => new XDigestStateRepository(corruptPath).load());
		const directory = await caught(() => new XDigestStateRepository(directoryPath).load());

		expect(corrupt).toBeInstanceOf(SyntaxError);
		expect(summary(directory)?.code).toBe('EISDIR');
		recordExampleCases(meta('unreadable-not-reset'), [
			{
				name: 'corrupt JSON rejects with SyntaxError',
				input: { text: '{oops' },
				error: summary(corrupt)
			},
			{
				name: 'directory path rejects with EISDIR',
				input: { path: 'directory.json', kind: 'directory' },
				error: summary(directory)
			}
		]);
	});
});
