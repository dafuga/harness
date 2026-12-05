import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { qaSyncSecret } from '../../src/workflows/agents-providers/run-qa-sync/qaSyncSecret';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const unitId = 'workflow.agents-providers-run-qa-sync-qa-sync-secret';
const symbol = 'qaSyncSecret';

async function withTokenDir(run: (dir: string) => Promise<void>): Promise<void> {
	const dir = await mkdtemp(join(tmpdir(), 'qa-sync-secret-example-'));
	try {
		await run(dir);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
}

async function writeTokenFile(path: string, content: string, mode: number): Promise<void> {
	await writeFile(path, content, 'utf8');
	chmodSync(path, mode);
}

async function captureError(promise: Promise<unknown>): Promise<{ name: string; message: string }> {
	try {
		await promise;
	} catch (caught) {
		const error = caught as Error;
		return { name: error.name, message: error.message };
	}
	throw new Error('Expected the token lookup to reject.');
}

test('env state reads the trimmed environment value when no file is given', async () => {
	const slack = await qaSyncSecret('slack', undefined, {
		HARNESS_QA_SLACK_TOKEN: ' fake-slack \n'
	})();
	const github = await qaSyncSecret('github', undefined, {
		HARNESS_QA_GITHUB_TOKEN: 'fake-github'
	})();
	expect(slack).toBe('fake-slack');
	expect(github).toBe('fake-github');
	recordExampleCases(
		{ unitId, symbol, state: 'env', evidence: 'examples-cases', file: 'env.json' },
		[
			{
				name: 'slack trims the HARNESS_QA_SLACK_TOKEN value',
				input: { kind: 'slack', env: { HARNESS_QA_SLACK_TOKEN: ' fake-slack \n' } },
				output: slack
			},
			{
				name: 'github reads HARNESS_QA_GITHUB_TOKEN',
				input: { kind: 'github', env: { HARNESS_QA_GITHUB_TOKEN: 'fake-github' } },
				output: github
			}
		]
	);
});

test('file-reread state prefers the private file and re-reads it on each call', async () => {
	await withTokenDir(async (dir) => {
		const path = join(dir, 'slack-token');
		const env = { HARNESS_QA_SLACK_TOKEN: 'fake-env' };
		await writeTokenFile(path, 'fake-one\n', 0o600);
		const get = qaSyncSecret('slack', path, env);
		const first = await get();
		await writeTokenFile(path, 'fake-two', 0o600);
		const second = await get();
		expect(first).toBe('fake-one');
		expect(second).toBe('fake-two');
		recordExampleCases(
			{
				unitId,
				symbol,
				state: 'file-reread',
				evidence: 'examples-cases',
				file: 'file-reread.json'
			},
			[
				{ name: 'first call reads the private file', input: { kind: 'slack', env }, output: first },
				{
					name: 'rewritten file is re-read on the next call',
					input: { kind: 'slack', env },
					output: second
				}
			]
		);
	});
});

test('file-permissions state refuses a token file readable by others', async () => {
	await withTokenDir(async (dir) => {
		const slackPath = join(dir, 'slack-token');
		const githubPath = join(dir, 'github-token');
		await writeTokenFile(slackPath, 'fake-slack\n', 0o640);
		await writeTokenFile(githubPath, 'fake-github\n', 0o640);
		const slack = await captureError(qaSyncSecret('slack', slackPath, {})());
		const github = await captureError(qaSyncSecret('github', githubPath, {})());
		expect(slack).toEqual({
			name: 'QaSyncError',
			message: '--slack-token-file must be readable by its owner only (chmod 600).'
		});
		expect(github).toEqual({
			name: 'QaSyncError',
			message: '--github-token-file must be readable by its owner only (chmod 600).'
		});
		recordExampleCases(
			{
				unitId,
				symbol,
				state: 'file-permissions',
				evidence: 'examples-cases',
				file: 'file-permissions.json'
			},
			[
				{
					name: 'slack file with mode 0640 is refused',
					input: { kind: 'slack', mode: 640 },
					error: slack
				},
				{
					name: 'github file with mode 0640 is refused',
					input: { kind: 'github', mode: 640 },
					error: github
				}
			]
		);
	});
});

test('missing-token state refuses empty or spaced tokens without echoing them', async () => {
	const github = await captureError(qaSyncSecret('github', undefined, {})());
	const slack = await captureError(
		qaSyncSecret('slack', undefined, { HARNESS_QA_SLACK_TOKEN: 'fake two' })()
	);
	expect(github).toEqual({
		name: 'QaSyncError',
		message: 'No usable github token: pass --github-token-file or set HARNESS_QA_GITHUB_TOKEN.'
	});
	expect(slack.message).toBe(
		'No usable slack token: pass --slack-token-file or set HARNESS_QA_SLACK_TOKEN.'
	);
	expect(slack.message).not.toContain('fake two');
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'missing-token',
			evidence: 'examples-cases',
			file: 'missing-token.json'
		},
		[
			{
				name: 'empty github environment is refused',
				input: { kind: 'github', env: {} },
				error: github
			},
			{
				name: 'spaced slack token is refused without echoing it',
				input: { kind: 'slack', env: { HARNESS_QA_SLACK_TOKEN: 'fake two' } },
				error: slack
			}
		]
	);
});
