import type { XDigestState } from '../../src/core/agents-providers/xDigest.types';
import { rm, writeFile } from 'node:fs/promises';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { ExpectedCliError } from '../../src/core/development-tooling/errors';
import { XDigestStateRepository } from '../../src/repositories/agents-providers/XDigestStateRepository';
import { createTempDirectory } from '../support/temporary';

const meta = (state: string) => ({
	unitId: 'repository.agents-providers-xdigest-state',
	symbol: 'XDigestStateRepository',
	state,
	evidence: 'examples-cases',
	file: `${state}.json`
});

async function withStateDir(run: (dir: string) => Promise<void>): Promise<void> {
	const dir = await createTempDirectory('xdigest-state-');
	try {
		await run(dir);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
}

const describeError = (error: unknown) =>
	error instanceof Error ? { name: error.name, message: error.message } : { name: 'unknown' };

test('Loads an empty state when the file is missing', async () => {
	await withStateDir(async (dir) => {
		const state = await new XDigestStateRepository(join(dir, 'state.json')).load();

		expect(state).toEqual({ version: 1, seen: [] });
		recordExampleCases(meta('missing-file-is-first-run'), [
			{
				name: 'loads a state file that does not exist yet',
				input: { path: 'state.json', present: false },
				output: state
			}
		]);
	});
});

test('Saves the state owner-only and loads it back', async () => {
	await withStateDir(async (dir) => {
		const file = join(dir, 'nested', 'state.json');
		const repository = new XDigestStateRepository(file);
		const state: XDigestState = { version: 1, seen: ['111', '222'], lastQueuedDay: '2026-11-29' };

		await repository.save(state);
		const loaded = await repository.load();
		const endsWithNewline = readFileSync(file, 'utf8').endsWith('\n');
		const mode = (statSync(file).mode & 0o777).toString(8);
		const entries = readdirSync(join(dir, 'nested'));

		expect(loaded).toEqual(state);
		expect(endsWithNewline).toBe(true);
		expect(mode).toBe('600');
		expect(entries).toEqual(['state.json']);
		recordExampleCases(meta('saves-and-loads-owner-only-state'), [
			{
				name: 'saves then loads sent ids and the last queued day',
				input: { state },
				output: loaded
			},
			{
				name: 'saved file ends with a newline',
				input: { path: 'nested/state.json' },
				output: endsWithNewline
			},
			{
				name: 'saved file has owner-only permission bits',
				input: { path: 'nested/state.json' },
				output: mode
			},
			{
				name: 'parent directory holds only the state file',
				input: { path: 'nested' },
				output: entries
			}
		]);
	});
});

test('Rejects a state file with an unknown format', async () => {
	await withStateDir(async (dir) => {
		const file = join(dir, 'state.json');
		await writeFile(file, '{"version":2,"seen":[]}');
		const repository = new XDigestStateRepository(file);
		let caught: unknown;
		try {
			await repository.load();
		} catch (error) {
			caught = error;
		}

		expect(caught).toBeInstanceOf(ExpectedCliError);
		expect(describeError(caught)).toEqual({
			name: 'ExpectedCliError',
			message: 'The X digest state file has an unknown format.'
		});
		recordExampleCases(meta('rejects-unknown-format'), [
			{
				name: 'loads a version 2 state file',
				input: { path: 'state.json', content: '{"version":2,"seen":[]}' },
				error: describeError(caught)
			}
		]);
	});
});

test('Requires an absolute path', () => {
	const construct = () => new XDigestStateRepository('relative/state.json');
	let caught: unknown;
	try {
		construct();
	} catch (error) {
		caught = error;
	}

	expect(caught).toBeInstanceOf(TypeError);
	expect(describeError(caught)).toEqual({
		name: 'TypeError',
		message: 'The X digest state requires an absolute path.'
	});
	recordExampleCases(meta('requires-absolute-path'), [
		{
			name: 'constructs with a relative path',
			input: { path: 'relative/state.json' },
			error: describeError(caught)
		}
	]);
});
