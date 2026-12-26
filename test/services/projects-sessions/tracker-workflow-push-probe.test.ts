import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { expect, test } from 'vitest';
import { withTempDir } from '../../support/temporary';
import {
	parseGhAuthStatus,
	parseGithubRepoSlug,
	probeRepositoryWorkflowPush,
	type WorkflowPushExec
} from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerWorkflowPushProbe';
import {
	guardWorkflowEditsBeforePush,
	isWorkflowFilePath
} from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerWorkflowPushGuard';
import { HookRunService } from '../../../src/cli/program/hook-run-service/HookRunService';

function syntheticExec(handlers: {
	remoteUrl?: string;
	credentialHelper?: string;
	ghAuthStatus?: string;
}): WorkflowPushExec {
	return async ({ executable, args }) => {
		if (executable === 'git' && args.includes('get-url')) {
			if (!handlers.remoteUrl) throw new Error('no remote');
			return handlers.remoteUrl;
		}
		if (executable === 'git' && args.includes('--get-urlmatch')) {
			return handlers.credentialHelper ?? '!gh auth git-credential';
		}
		if (executable === 'gh' && args[1] === 'repos/dafuga/harness') return 'true';
		if (executable === 'gh' && args[0] === 'auth') {
			if (!handlers.ghAuthStatus) throw new Error('not logged in');
			return handlers.ghAuthStatus;
		}
		throw new Error(`unexpected command: ${executable} ${args.join(' ')}`);
	};
}

test('parses GitHub repository slugs, workflow paths, and gh auth status without reading tokens', () => {
	expect(parseGithubRepoSlug('https://github.com/dafuga/harness.git')).toBe('dafuga/harness');
	expect(parseGithubRepoSlug('git@github.com:DaFuga/Harness.git')).toBe('dafuga/harness');
	expect(parseGithubRepoSlug('/tmp/local-bare.git')).toBeUndefined();

	expect(isWorkflowFilePath('.github/workflows/harness-verify.yml')).toBe(true);
	expect(isWorkflowFilePath('./.github/workflows/ci.yaml')).toBe(true);
	expect(isWorkflowFilePath('src/workflows/verification-evidence/runVerify.ts')).toBe(false);

	const appStatus = parseGhAuthStatus(
		'github.com\n  ✓ Logged in to github.com account harness-dcnuc3[bot] (/home/harness/.config/gh/hosts.yml)\n  - Token: ghs_redacted'
	);
	expect(appStatus).toEqual({ identity: 'harness-dcnuc3[bot]' });

	const userStatus = parseGhAuthStatus(
		"github.com\n  ✓ Logged in to github.com account dafuga (keyring)\n  - Token scopes: 'gist', 'read:org', 'repo', 'workflow'"
	);
	expect(userStatus).toEqual({
		identity: 'dafuga',
		scopes: ['gist', 'read:org', 'repo', 'workflow']
	});
});

test('probe classifies dcnuc3 App-denied and trusted authorized runner verdicts', async () => {
	const appDenied = await probeRepositoryWorkflowPush('/repo', {
		exec: syntheticExec({
			remoteUrl: 'https://github.com/dafuga/harness.git',
			credentialHelper: '!exec "$HOME/.config/gh/harness-github-app-credential"',
			ghAuthStatus: '✓ Logged in to github.com account harness-dcnuc3[bot]'
		})
	});
	expect(appDenied).toMatchObject({
		repo: 'dafuga/harness',
		identity: 'harness-dcnuc3[bot]',
		state: 'denied',
		source: 'github-app'
	});

	const trustedAuth = await probeRepositoryWorkflowPush('/repo', {
		exec: syntheticExec({
			remoteUrl: 'https://github.com/dafuga/harness.git',
			ghAuthStatus: '✓ Logged in to github.com account dafuga'
		}),
		trustedMetadata: { 'dafuga/harness': { identity: 'dafuga', state: 'authorized' } }
	});
	expect(trustedAuth).toMatchObject({
		repo: 'dafuga/harness',
		identity: 'dafuga',
		state: 'authorized',
		source: 'trusted-metadata'
	});
});

test('probe classifies identity mismatch, unknown capability, and OAuth workflow scope', async () => {
	const identityMismatch = await probeRepositoryWorkflowPush('/repo', {
		exec: syntheticExec({
			remoteUrl: 'https://github.com/dafuga/harness.git',
			ghAuthStatus: '✓ Logged in to github.com account harness-dcnuc3[bot]'
		}),
		trustedMetadata: { 'dafuga/harness': { identity: 'dafuga', state: 'authorized' } }
	});
	expect(identityMismatch).toMatchObject({
		repo: 'dafuga/harness',
		identity: 'harness-dcnuc3[bot]',
		state: 'denied',
		source: 'trusted-metadata'
	});

	const unrelated = await probeRepositoryWorkflowPush('/repo', {
		exec: syntheticExec({
			remoteUrl: 'git@github.com:dafuga/harness.git',
			ghAuthStatus: "Logged in to github.com account dafuga\nToken scopes: 'repo', 'workflow'"
		})
	});
	expect(unrelated?.state).toBe('unknown');
	const unknown = await probeRepositoryWorkflowPush('/repo', {
		exec: syntheticExec({ remoteUrl: 'https://github.com/dafuga/harness.git' })
	});
	expect(unknown).toMatchObject({ identity: 'unknown', state: 'unknown', source: 'unverified' });

	const oauthAuth = await probeRepositoryWorkflowPush('/repo', {
		exec: syntheticExec({
			remoteUrl: 'https://github.com/dafuga/harness.git',
			ghAuthStatus: "✓ Logged in to github.com account dafuga\n  - Token scopes: 'repo', 'workflow'"
		})
	});
	expect(oauthAuth).toMatchObject({
		repo: 'dafuga/harness',
		identity: 'dafuga',
		state: 'authorized',
		source: 'oauth-scope'
	});
});

function initWorkflowRepo(root: string) {
	const git = (...args: string[]) =>
		execFileSync('git', ['-C', root, ...args], {
			encoding: 'utf8',
			env: {
				...process.env,
				GIT_AUTHOR_NAME: 'Test',
				GIT_AUTHOR_EMAIL: 'test@example.com',
				GIT_COMMITTER_NAME: 'Test',
				GIT_COMMITTER_EMAIL: 'test@example.com'
			}
		}).trim();
	git('init', '-b', 'main');
	writeFileSync(join(root, 'README.md'), 'hello\n');
	git('add', 'README.md');
	git('commit', '-m', 'chore: initial');
	const base = git('rev-parse', 'HEAD');
	writeFileSync(join(root, 'README.md'), 'updated\n');
	git('add', 'README.md');
	git('commit', '-m', 'chore: docs update');
	const sourceHead = git('rev-parse', 'HEAD');
	mkdirSync(join(root, '.github', 'workflows'), { recursive: true });
	writeFileSync(join(root, '.github', 'workflows', 'harness-verify.yml'), 'name: verify\n');
	git('add', '.github/workflows/harness-verify.yml');
	git('commit', '-m', 'chore: workflow edit');
	return { base, sourceHead, wfHead: git('rev-parse', 'HEAD') };
}

const deniedProbe = async () => ({
	repo: 'dafuga/harness',
	identity: 'harness-dcnuc3[bot]',
	state: 'denied' as const,
	source: 'github-app' as const,
	detail: 'GitHub App lacks workflows:write'
});

test('post-launch pre-push guard blocks workflow edits discovered after launch before first push', () =>
	withTempDir('workflow-push-guard-', async (root) => {
		const { base, sourceHead, wfHead } = initWorkflowRepo(root);
		const sourceGuard = await guardWorkflowEditsBeforePush({
			cwd: root,
			base,
			head: sourceHead,
			probe: deniedProbe
		});
		expect(sourceGuard).toEqual({ allowed: true, files: [] });

		const blocked = await guardWorkflowEditsBeforePush({
			cwd: root,
			base,
			head: wfHead,
			probe: deniedProbe
		});
		expect(blocked.allowed).toBe(false);
		if (!blocked.allowed) {
			expect(blocked.files).toEqual(['.github/workflows/harness-verify.yml']);
			expect(blocked.reason).toContain('dafuga/harness');
			expect(blocked.reason).toContain('harness-dcnuc3[bot]');
		}

		const authorized = await guardWorkflowEditsBeforePush({
			cwd: root,
			base,
			head: wfHead,
			probe: async () => ({
				repo: 'dafuga/harness',
				identity: 'dafuga',
				state: 'authorized',
				source: 'trusted-metadata'
			})
		});
		expect(authorized.allowed).toBe(true);

		const unresolved = await guardWorkflowEditsBeforePush({
			cwd: root,
			base,
			head: wfHead,
			probe: async () => undefined
		});
		expect(unresolved.allowed).toBe(false);
		const hook = new HookRunService(root, deniedProbe);
		const hookOutcome = await hook.prePush(`refs/heads/main ${wfHead} refs/heads/main ${base}\n`);
		expect(hookOutcome.verified).toHaveLength(0);
		expect(hookOutcome.blocked[0]?.failures[0]).toContain('.github/workflows/harness-verify.yml');
	}));
