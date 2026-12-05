import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { qaSyncSecret } from '../../src/workflows/agents-providers/run-qa-sync/qaSyncSecret';
import { mkdtempSync, rmSync, chmodSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const unitId = 'workflow.agents-providers-run-qa-sync-qa-sync-secret';
const symbol = 'qaSyncSecret';

function withTempDir(run: (dir: string) => Promise<void>): Promise<void> {
	const dir = mkdtempSync(join(tmpdir(), 'qa-sync-secret-'));
	return run(dir).finally(() => rmSync(dir, { recursive: true, force: true }));
}

function writeSecretFile(dir: string, content: string, mode: number): string {
	const file = join(dir, 'token');
	writeFileSync(file, content, 'utf8');
	chmodSync(file, mode);
	return file;
}

async function failureOf(promise: Promise<unknown>): Promise<Error> {
	try {
		await promise;
	} catch (caught) {
		return caught as Error;
	}
	throw new Error('Expected the promise to reject.');
}

function recordCases(state: string, cases: Parameters<typeof recordExampleCases>[1]): void {
	recordExampleCases(
		{ unitId, symbol, state, evidence: 'examples-cases', file: `${state}.json` },
		cases
	);
}

test('env: the trimmed environment value is used without a file', async () => {
	const slack = await qaSyncSecret('slack', undefined, {
		HARNESS_QA_SLACK_TOKEN: ' fake-slack \n'
	})();
	const github = await qaSyncSecret('github', undefined, {
		HARNESS_QA_GITHUB_TOKEN: 'fake-github'
	})();
	expect(slack).toBe('fake-slack');
	expect(github).toBe('fake-github');
	recordCases('env', [
		{
			name: 'slack env value is trimmed',
			input: { kind: 'slack', env: { HARNESS_QA_SLACK_TOKEN: ' fake-slack \n' } },
			output: slack
		},
		{
			name: 'github reads its own variable',
			input: { kind: 'github', env: { HARNESS_QA_GITHUB_TOKEN: 'fake-github' } },
			output: github
		}
	]);
});

test('file-reread: a private file wins and is re-read on each call', async () => {
	await withTempDir(async (dir) => {
		const file = writeSecretFile(dir, 'fake-one\n', 0o600);
		const env = { HARNESS_QA_SLACK_TOKEN: 'fake-env' };
		const get = qaSyncSecret('slack', file, env);
		const first = await get();
		writeFileSync(file, 'fake-two\n', 'utf8');
		const second = await get();
		expect(first).toBe('fake-one');
		expect(second).toBe('fake-two');
		recordCases('file-reread', [
			{ name: 'private file beats the environment', input: { content: 'fake-one' }, output: first },
			{ name: 'rewritten file is read again', input: { content: 'fake-two' }, output: second }
		]);
	});
});

test('file-permissions: a shared file is refused', async () => {
	await withTempDir(async (dir) => {
		const slackFile = writeSecretFile(dir, 'fake-shared\n', 0o640);
		const githubFile = writeSecretFile(dir, 'fake-shared\n', 0o640);
		const slackError = await failureOf(qaSyncSecret('slack', slackFile, {})());
		const githubError = await failureOf(qaSyncSecret('github', githubFile, {})());
		expect(slackError.name).toBe('QaSyncError');
		expect(slackError.message).toBe(
			'--slack-token-file must be readable by its owner only (chmod 600).'
		);
		expect(githubError.message).toBe(
			'--github-token-file must be readable by its owner only (chmod 600).'
		);
		recordCases('file-permissions', [
			{
				name: 'slack file mode 0640 is refused',
				input: { mode: '0640' },
				error: slackError.message
			},
			{
				name: 'github file mode 0640 is refused',
				input: { mode: '0640' },
				error: githubError.message
			}
		]);
	});
});

test('missing-token: empty or spaced tokens are refused without echoing them', async () => {
	const missing = await failureOf(qaSyncSecret('github', undefined, {})());
	const spaced = await failureOf(
		qaSyncSecret('slack', undefined, { HARNESS_QA_SLACK_TOKEN: 'fake two' })()
	);
	expect(missing.message).toBe(
		'No usable github token: pass --github-token-file or set HARNESS_QA_GITHUB_TOKEN.'
	);
	expect(spaced.message).toBe(
		'No usable slack token: pass --slack-token-file or set HARNESS_QA_SLACK_TOKEN.'
	);
	expect(spaced.message).not.toContain('fake two');
	recordCases('missing-token', [
		{ name: 'github with no token is refused', input: { env: {} }, error: missing.message },
		{
			name: 'spaced slack token is refused without echo',
			input: { env: { HARNESS_QA_SLACK_TOKEN: 'fake two' } },
			error: spaced.message
		}
	]);
});
