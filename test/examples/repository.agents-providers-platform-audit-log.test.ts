import type { PlatformAuditEvent } from '../../src/core/agents-providers/platformAdapter.types';
import { chmodSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { withTempDir } from '../support/temporary';
import { PlatformAuditLogRepository } from '../../src/repositories/agents-providers/PlatformAuditLogRepository';

/** Synthetic event whose only serialized field is its kind, so the journal bytes are exact. */
const event = (kind: string) => ({ kind }) as PlatformAuditEvent;

/** Plain description of a thrown or rejected value, so it can be recorded as JSON. */
async function failureOf(run: () => unknown): Promise<{ name: string; message: string }> {
	try {
		await run();
		return { name: 'none', message: '' };
	} catch (error) {
		return error instanceof Error
			? { name: error.name, message: error.message }
			: { name: 'non-error', message: '' };
	}
}

/** Presence check for a void result, since undefined is not JSON-serializable. */
const settled = (value: unknown) => ({ resolved: value === undefined });

test('Appends one JSON line per event to an owner-only file', async () => {
	await withTempDir('platform-audit-log-', async (directory) => {
		const path = join(directory, 'audit.log');
		const repository = new PlatformAuditLogRepository(path);
		const first = settled(await repository.append(event('a')));
		const second = settled(await repository.append(event('b')));

		expect(readFileSync(path, 'utf8')).toBe('{"kind":"a"}\n{"kind":"b"}\n');
		expect(statSync(path).mode & 0o777).toBe(0o600);
		recordExampleCases(
			{
				unitId: 'repository.agents-providers-platform-audit-log',
				symbol: 'PlatformAuditLogRepository',
				state: 'appends-json-lines-owner-only',
				evidence: 'examples-cases',
				file: 'appends-json-lines-owner-only.json'
			},
			[
				{ name: 'appends kind a to a new owner-only file', input: { kind: 'a' }, output: first },
				{ name: 'appends kind b after kind a', input: { kind: 'b' }, output: second }
			]
		);
	});
});

test('Refuses a file other users can read', async () => {
	await withTempDir('platform-audit-log-shared-', async (directory) => {
		const path = join(directory, 'audit.log');
		writeFileSync(path, '');
		chmodSync(path, 0o644);
		const repository = new PlatformAuditLogRepository(path);
		const failure = await failureOf(() => repository.append(event('a')));

		expect(failure).toEqual({
			name: 'TypeError',
			message: 'A platform audit log requires an owner-only regular file.'
		});
		expect(readFileSync(path, 'utf8')).toBe('');
		recordExampleCases(
			{
				unitId: 'repository.agents-providers-platform-audit-log',
				symbol: 'PlatformAuditLogRepository',
				state: 'shared-file-is-refused',
				evidence: 'examples-cases',
				file: 'shared-file-is-refused.json'
			},
			[
				{
					name: 'appends kind a to a group-readable file',
					input: { kind: 'a', mode: '0644' },
					error: failure
				}
			]
		);
	});
});

test('Refuses a relative log path', async () => {
	const failure = await failureOf(() => new PlatformAuditLogRepository('audit.log'));

	expect(failure).toEqual({
		name: 'TypeError',
		message: 'A platform audit log requires an absolute path.'
	});
	recordExampleCases(
		{
			unitId: 'repository.agents-providers-platform-audit-log',
			symbol: 'PlatformAuditLogRepository',
			state: 'relative-path-is-refused',
			evidence: 'examples-cases',
			file: 'relative-path-is-refused.json'
		},
		[
			{
				name: 'constructs with the relative path audit.log',
				input: { path: 'audit.log' },
				error: failure
			}
		]
	);
});
