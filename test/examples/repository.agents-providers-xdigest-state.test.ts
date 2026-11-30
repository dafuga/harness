import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	statSync,
	writeFileSync,
	mkdirSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { XDigestStateRepository } from '../../src/repositories/agents-providers/XDigestStateRepository';
import { ExpectedCliError } from '../../src/core/development-tooling/errors';

const UNIT_ID = 'repository.agents-providers-xdigest-state';
const SYMBOL = 'XDigestStateRepository';

function makeDir(): string {
	return mkdtempSync(join(tmpdir(), 'xdigest-state-'));
}

async function errorOf(action: () => Promise<unknown>): Promise<unknown> {
	try {
		await action();
	} catch (caught) {
		return caught;
	}
	return undefined;
}

test('a relative path is refused at construction', () => {
	let error: unknown;
	try {
		new XDigestStateRepository('state.json');
	} catch (caught) {
		error = caught;
	}
	expect(error).toBeInstanceOf(TypeError);
	expect((error as Error).message).toBe('The X digest state requires an absolute path.');
	recordExampleCases(
		{
			unitId: UNIT_ID,
			symbol: SYMBOL,
			state: 'relative-path-rejected',
			evidence: 'examples-cases',
			file: 'relative-path-rejected.json'
		},
		[
			{
				name: 'relative path is refused',
				input: 'state.json',
				error: (error as Error).message
			}
		]
	);
});

test('a missing file loads as an empty first-run state', async () => {
	const dir = makeDir();
	try {
		const state = await new XDigestStateRepository(join(dir, 'none.json')).load();
		expect(state).toStrictEqual({ version: 1, seen: [] });
		recordExampleCases(
			{
				unitId: UNIT_ID,
				symbol: SYMBOL,
				state: 'missing-file-first-run',
				evidence: 'examples-cases',
				file: 'missing-file-first-run.json'
			},
			[{ name: 'missing file loads as first run', input: 'none.json', output: state }]
		);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test('save creates owner-only folders and file atomically and load reads it back', async () => {
	const dir = makeDir();
	try {
		const path = join(dir, 'nested', 'state.json');
		const repository = new XDigestStateRepository(path);
		const state = { version: 1 as const, seen: ['1', '2'], lastQueuedDay: '2026-01-02' };
		await repository.save(state);
		expect(readFileSync(path, 'utf8')).toBe(JSON.stringify(state) + '\n');
		expect(statSync(path).mode & 0o777).toBe(0o600);
		expect(statSync(join(dir, 'nested')).mode & 0o777).toBe(0o700);
		expect(readdirSync(join(dir, 'nested'))).toStrictEqual(['state.json']);
		const loaded = await repository.load();
		expect(loaded).toEqual(state);
		await repository.save({ version: 1, seen: ['3'] });
		const overwritten = await repository.load();
		expect(overwritten.seen).toStrictEqual(['3']);
		recordExampleCases(
			{
				unitId: UNIT_ID,
				symbol: SYMBOL,
				state: 'save-owner-only-roundtrip',
				evidence: 'examples-cases',
				file: 'save-owner-only-roundtrip.json'
			},
			[
				{ name: 'save then load returns the same state', input: state, output: loaded },
				{ name: 'second save overwrites the file', input: { seen: ['3'] }, output: overwritten }
			]
		);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test('a file with the wrong version or shape is refused', async () => {
	const dir = makeDir();
	try {
		const path = join(dir, 'state.json');
		const repository = new XDigestStateRepository(path);
		const message = 'The X digest state file has an unknown format.';
		const cases = [
			{ name: 'wrong version is refused', raw: '{"version":2,"seen":[]}' },
			{ name: 'non-array seen is refused', raw: '{"version":1,"seen":"x"}' }
		];
		const recorded: Array<{ name: string; input: unknown; error: unknown }> = [];
		for (const item of cases) {
			writeFileSync(path, item.raw);
			const error = await errorOf(() => repository.load());
			expect(error).toBeInstanceOf(ExpectedCliError);
			expect((error as Error).message).toBe(message);
			recorded.push({ name: item.name, input: item.raw, error: (error as Error).message });
		}
		recordExampleCases(
			{
				unitId: UNIT_ID,
				symbol: SYMBOL,
				state: 'unknown-format-rejected',
				evidence: 'examples-cases',
				file: 'unknown-format-rejected.json'
			},
			recorded
		);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test('corrupt or unreadable files reject instead of resetting', async () => {
	const dir = makeDir();
	try {
		const corruptPath = join(dir, 'corrupt.json');
		writeFileSync(corruptPath, '{oops');
		const corruptError = await errorOf(() => new XDigestStateRepository(corruptPath).load());
		expect(corruptError).toBeInstanceOf(SyntaxError);

		const directoryPath = join(dir, 'as-directory');
		mkdirSync(directoryPath);
		const directoryError = await errorOf(() => new XDigestStateRepository(directoryPath).load());
		expect((directoryError as { code?: string }).code).toBe('EISDIR');

		recordExampleCases(
			{
				unitId: UNIT_ID,
				symbol: SYMBOL,
				state: 'unreadable-not-reset',
				evidence: 'examples-cases',
				file: 'unreadable-not-reset.json'
			},
			[
				{
					name: 'corrupt JSON rejects with SyntaxError',
					input: '{oops',
					error: (corruptError as Error).name
				},
				{
					name: 'directory path rejects with EISDIR',
					input: 'as-directory',
					error: (directoryError as { code?: string }).code
				}
			]
		);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});
