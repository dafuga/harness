import { test } from 'vitest';
import { chmodSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { QaSyncError } from '../../src/core/agents-providers/QaSyncError';
import { qaSyncSecret } from '../../src/workflows/agents-providers/run-qa-sync/qaSyncSecret';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { createTempDirectorySync } from '../support/temporary';

const unitId = 'workflow.agents-providers-run-qa-sync-qa-sync-secret';

async function settle(
	read: () => Promise<string>
): Promise<
	{ output: string } | { error: { name: string; message: string; qaSyncError: boolean } }
> {
	try {
		return { output: await read() };
	} catch (error) {
		return {
			error: {
				name: error instanceof Error ? error.name : 'non-error',
				message: error instanceof Error ? error.message : '',
				qaSyncError: error instanceof QaSyncError
			}
		};
	}
}

function record(
	state: string,
	cases: Array<{ name: string; input: unknown } & Awaited<ReturnType<typeof settle>>>
): void {
	recordExampleCases(
		{ unitId, symbol: 'qaSyncSecret', state, evidence: 'examples-cases', file: `${state}.json` },
		cases
	);
}

test('Reads a trimmed token from the environment', async () => {
	const env = { HARNESS_QA_SLACK_TOKEN: '  xoxb-test  ' };
	const result = await settle(qaSyncSecret('slack', undefined, env));
	expect(result).toEqual({ output: 'xoxb-test' });
	record('reads-trimmed-token-from-env', [
		{
			name: 'trims the slack token read from the environment',
			input: { kind: 'slack', env },
			...result
		}
	]);
});

test('Reads a token from an owner-only file', async () => {
	const directory = createTempDirectorySync('qa-sync-secret-');
	try {
		const path = join(directory, 'token.txt');
		writeFileSync(path, 'ghp-file-token\n');
		chmodSync(path, 0o600);
		const result = await settle(qaSyncSecret('github', path, {}));
		expect(result).toEqual({ output: 'ghp-file-token' });
		record('reads-owner-only-token-file', [
			{
				name: 'reads a github token from a 0600 file',
				input: { kind: 'github', file: 'token.txt', mode: '0600', env: {} },
				...result
			}
		]);
	} finally {
		rmSync(directory, { recursive: true, force: true });
	}
});

test('Rejects a token file readable by others', async () => {
	const directory = createTempDirectorySync('qa-sync-secret-');
	try {
		const path = join(directory, 'token.txt');
		writeFileSync(path, 'ghp-file-token\n');
		chmodSync(path, 0o644);
		const result = await settle(qaSyncSecret('github', path, {}));
		expect(result).toEqual({
			error: {
				name: 'QaSyncError',
				message: '--github-token-file must be readable by its owner only (chmod 600).',
				qaSyncError: true
			}
		});
		record('rejects-group-readable-file', [
			{
				name: 'refuses a github token file with mode 0644',
				input: { kind: 'github', file: 'token.txt', mode: '0644', env: {} },
				...result
			}
		]);
	} finally {
		rmSync(directory, { recursive: true, force: true });
	}
});

test('Rejects a missing or whitespace-containing token', async () => {
	const refusal = {
		error: {
			name: 'QaSyncError',
			message: 'No usable slack token: pass --slack-token-file or set HARNESS_QA_SLACK_TOKEN.',
			qaSyncError: true
		}
	};
	const missingEnv = {};
	const spacedEnv = { HARNESS_QA_SLACK_TOKEN: 'two words' };
	const missing = await settle(qaSyncSecret('slack', undefined, missingEnv));
	const spaced = await settle(qaSyncSecret('slack', undefined, spacedEnv));
	expect(missing).toEqual(refusal);
	expect(spaced).toEqual(refusal);
	record('rejects-missing-or-spaced-token', [
		{
			name: 'refuses a slack token that is unset',
			input: { kind: 'slack', env: missingEnv },
			...missing
		},
		{
			name: 'refuses a slack token containing whitespace',
			input: { kind: 'slack', env: spacedEnv },
			...spaced
		}
	]);
});
