import { readFileSync, statSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { withTempDir } from '../support/temporary';
import type { XDigestSendState } from '../../src/core/agents-providers/xDigestSend.types';
import { ExpectedCliError } from '../../src/core/development-tooling/errors';
import { XDigestSendStateRepository } from '../../src/repositories/agents-providers/XDigestSendStateRepository';

const meta = (state: string) => ({
	unitId: 'repository.agents-providers-xdigest-send-state',
	symbol: 'XDigestSendStateRepository',
	state,
	evidence: 'examples-cases',
	file: `${state}.json`
});

const firstRun: XDigestSendState = { version: 1, next: 0, closed: false };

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
function summary(error: unknown): { name: string; message: string } | null {
	return error instanceof Error ? { name: error.name, message: error.message } : null;
}

test('Loads a first-run state when the file is missing', async () => {
	await withTempDir('xdigest-send-state-first-run-', async (root) => {
		const path = join(root, 'state', 'send.json');
		const loaded = await new XDigestSendStateRepository(path).load();
		const relative = await caught(() => new XDigestSendStateRepository('send.json'));

		expect(loaded).toEqual(firstRun);
		expect(relative).toBeInstanceOf(TypeError);
		expect(summary(relative)?.message).toBe('The X digest send state needs an absolute path.');
		recordExampleCases(meta('missing-file-is-first-run'), [
			{
				name: 'missing send.json loads the first-run state',
				input: { file: 'state/send.json', present: false },
				output: loaded
			},
			{
				name: 'relative path is refused before any file is read',
				input: { path: 'send.json' },
				error: summary(relative)
			}
		]);
	});
});

test('Saves state into a new directory and loads it back', async () => {
	await withTempDir('xdigest-send-state-save-', async (root) => {
		const path = join(root, 'nested', 'state', 'send.json');
		const state: XDigestSendState = { version: 1, day: '2026-11-29', next: 2, closed: false };
		const repository = new XDigestSendStateRepository(path);
		const saved = await repository.save(state);
		const loaded = await repository.load();
		const raw = readFileSync(path, 'utf8');
		const mode = statSync(path).mode & 0o777;

		expect(saved).toBeUndefined();
		expect(loaded).toEqual(state);
		expect(raw.endsWith('\n')).toBe(true);
		expect(mode).toBe(0o600);
		recordExampleCases(meta('save-then-load-round-trips'), [
			{
				name: 'save writes the day state into a new nested directory',
				input: state,
				output: { resolved: saved === undefined }
			},
			{
				name: 'load reads back the saved state',
				input: { file: 'nested/state/send.json' },
				output: loaded
			},
			{
				name: 'saved file ends with a newline and is owner-only',
				input: { file: 'nested/state/send.json' },
				output: { endsWithNewline: raw.endsWith('\n'), mode: mode.toString(8) }
			}
		]);
	});
});

test('Refuses a state file with an unknown format', async () => {
	await withTempDir('xdigest-send-state-unknown-', async (root) => {
		const path = join(root, 'send.json');
		const raw = '{"version":2,"next":0}';
		await writeFile(path, raw);
		const error = await caught(() => new XDigestSendStateRepository(path).load());

		expect(error).toBeInstanceOf(ExpectedCliError);
		expect(summary(error)?.message).toBe('The X digest send state file has an unknown format.');
		recordExampleCases(meta('unknown-format-is-refused'), [
			{
				name: 'version 2 state file is refused as an unknown format',
				input: { file: 'send.json', raw },
				error: summary(error)
			}
		]);
	});
});
