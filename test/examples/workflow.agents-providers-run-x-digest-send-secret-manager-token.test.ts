import { test, vi } from 'vitest';
import { ExpectedCliError } from '../../src/core/development-tooling/errors';
import { secretManagerToken } from '../../src/workflows/agents-providers/run-x-digest-send/secretManagerToken';
import type { SecretCommand } from '../../src/workflows/agents-providers/run-x-digest-send/secretManagerToken.types';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';

const unitId = 'workflow.agents-providers-run-x-digest-send-secret-manager-token';
const symbol = 'secretManagerToken';
const secret = { project: 'proj', name: 'slack-bot' };
const gcloudArgs = [
	'secrets',
	'versions',
	'access',
	'latest',
	'--secret=slack-bot',
	'--project=proj'
];

test('Reads the trimmed token with gcloud', async () => {
	const execute = vi.fn<SecretCommand>(async () => '  tok-123\n');
	const output = await secretManagerToken(secret, execute);
	const calls = execute.mock.calls.map(([command, args]) => ({ command, args }));
	expect(output).toBe('tok-123');
	expect(execute).toHaveBeenCalledWith('gcloud', gcloudArgs);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'reads-trimmed-token-with-gcloud',
			evidence: 'examples-cases',
			file: 'reads-trimmed-token-with-gcloud.json'
		},
		[
			{
				name: 'stdout with surrounding whitespace is trimmed',
				input: { secret, stdout: '  tok-123\n' },
				output: { token: output, calls }
			}
		]
	);
});

test('Throws a fixed error that hides the command output', async () => {
	const execute = vi.fn<SecretCommand>(async () => {
		throw new Error('stderr: secret-ish output');
	});
	const error = await secretManagerToken(secret, execute).then(
		() => undefined,
		(caught: unknown) => caught
	);
	const message = error instanceof Error ? error.message : undefined;
	expect(error).toBeInstanceOf(ExpectedCliError);
	expect(message).toBe('Could not read slack-bot with gcloud.');
	expect(message).not.toContain('secret-ish');
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'failure-hides-command-output',
			evidence: 'examples-cases',
			file: 'failure-hides-command-output.json'
		},
		[
			{
				name: 'gcloud rejects with stderr text that must not leak',
				input: { secret, rejectedWith: 'stderr: secret-ish output' },
				error: {
					name: error instanceof ExpectedCliError ? error.name : undefined,
					message
				}
			}
		]
	);
});
