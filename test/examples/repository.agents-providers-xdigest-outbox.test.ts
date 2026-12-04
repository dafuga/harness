/**
 * Examples for XDigestOutboxRepository. Each state calls the unit with explicit inputs,
 * asserts the observed result, and records every case with the actual output.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'vitest';
import type { XDigestOutbox } from '../../src/core/agents-providers/xDigest.types';
import { XDigestOutboxRepository } from '../../src/repositories/agents-providers/XDigestOutboxRepository';
import { recordExampleCases } from '../support/recordExampleCases';
import { withTempDir } from '../support/temporary';
import { expect } from '../verificationExpect';

const unitId = 'repository.agents-providers-xdigest-outbox';
const symbol = 'XDigestOutboxRepository';
const evidence = 'examples-cases';

function thrownBy(run: () => unknown): unknown {
	try {
		run();
	} catch (error) {
		return error;
	}
	return undefined;
}

test('Refuses a relative outbox directory', () => {
	const error = thrownBy(() => new XDigestOutboxRepository('outbox'));
	const described = error instanceof Error ? { name: error.name, message: error.message } : null;

	expect(error instanceof TypeError).toBe(true);
	expect(described).toEqual({
		name: 'TypeError',
		message: 'The X digest outbox must be an absolute path.'
	});
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'relative-directory-is-refused',
			evidence,
			file: 'relative-directory-is-refused.json'
		},
		[
			{
				name: 'relative directory throws before any file is touched',
				input: { directory: 'outbox' },
				error: described
			}
		]
	);
});

test("Writes the day's entry into a newly made directory", async () => {
	await withTempDir('xdigest-outbox-', async (root) => {
		const dir = join(root, 'outbox');
		const entry: XDigestOutbox = { version: 1, day: '2026-11-29', messages: ['hi'] };
		const result = await new XDigestOutboxRepository(dir).write(entry);
		const text = readFileSync(join(dir, '2026-11-29.json'), 'utf8');
		const files = readdirSync(dir);

		expect(result).toBeUndefined();
		expect(text).toBe(JSON.stringify(entry) + '\n');
		expect(files).toEqual(['2026-11-29.json']);
		recordExampleCases(
			{
				unitId,
				symbol,
				state: 'writes-day-file-in-new-directory',
				evidence,
				file: 'writes-day-file-in-new-directory.json'
			},
			[
				{
					name: 'entry is written to a directory that did not exist',
					input: { directory: 'outbox (not yet existing)', entry },
					output: { resolved: result === undefined, text, files }
				}
			]
		);
	});
});

test('Keeps only the last seven day files', async () => {
	await withTempDir('xdigest-outbox-', async (dir) => {
		const older = ['20', '21', '22', '23', '24', '25', '26', '27'].map(
			(day) => `2026-11-${day}.json`
		);
		for (const name of older) writeFileSync(join(dir, name), '{}\n');
		writeFileSync(join(dir, 'notes.txt'), 'keep\n');

		const entry: XDigestOutbox = { version: 1, day: '2026-11-28', messages: [] };
		const result = await new XDigestOutboxRepository(dir).write(entry);
		const files = readdirSync(dir).sort();
		const kept = ['22', '23', '24', '25', '26', '27', '28'].map((day) => `2026-11-${day}.json`);

		expect(result).toBeUndefined();
		expect(files).toEqual([...kept, 'notes.txt']);
		recordExampleCases(
			{
				unitId,
				symbol,
				state: 'keeps-only-last-seven-days',
				evidence,
				file: 'keeps-only-last-seven-days.json'
			},
			[
				{
					name: 'eighth day file is written and the two oldest day files are removed',
					input: {
						directory: 'eight day files plus notes.txt',
						day: entry.day
					},
					output: { resolved: result === undefined, files }
				}
			]
		);
	});
});
