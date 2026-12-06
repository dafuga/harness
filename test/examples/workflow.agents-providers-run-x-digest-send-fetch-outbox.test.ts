import { test, vi } from 'vitest';
import { fetchOutbox } from '../../src/workflows/agents-providers/run-x-digest-send/fetchOutbox';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';

const source = { host: 'box', directory: '/srv/outbox' };
const day = '2026-11-29';

test("Reads the day's outbox file over SSH", async () => {
	const execute = vi.fn(async () => '{"version":1}');
	const output = await fetchOutbox(source, day, execute);
	expect(output).toBe('{"version":1}');
	expect(execute).toHaveBeenCalledTimes(1);
	expect(execute).toHaveBeenCalledWith('ssh', [
		'-o',
		'BatchMode=yes',
		'-o',
		'ConnectTimeout=20',
		'box',
		'cat -- /srv/outbox/2026-11-29.json'
	]);
	recordExampleCases(
		{
			unitId: 'workflow.agents-providers-run-x-digest-send-fetch-outbox',
			symbol: 'fetchOutbox',
			state: 'reads-day-file-over-ssh',
			evidence: 'examples-cases',
			file: 'reads-day-file-over-ssh.json'
		},
		[
			{
				name: 'a day file that the collecting computer returns',
				input: { source, day, remoteCommand: 'cat -- /srv/outbox/2026-11-29.json' },
				output
			}
		]
	);
});

test('Resolves undefined when the command fails', async () => {
	const execute = vi.fn(async (): Promise<string> => {
		throw new Error('no such file');
	});
	const output = await fetchOutbox(source, day, execute);
	expect(output).toBeUndefined();
	expect(execute).toHaveBeenCalledTimes(1);
	recordExampleCases(
		{
			unitId: 'workflow.agents-providers-run-x-digest-send-fetch-outbox',
			symbol: 'fetchOutbox',
			state: 'failed-command-means-wait',
			evidence: 'examples-cases',
			file: 'failed-command-means-wait.json'
		},
		[
			{
				name: 'a command that throws because the file is missing',
				input: { source, day, executeError: 'no such file' },
				output: { resolvedUndefined: output === undefined }
			}
		]
	);
});
