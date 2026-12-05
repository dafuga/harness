import { expect, vi } from 'vitest';
import { GithubOwnerService } from '../../src/lib/verification-evidence/server/auth/GithubOwnerService';
import { InstallationTokenService } from '../../src/services/installation-token-service/InstallationTokenService';
import { commit, tree } from './projectionFixture';

export const collaborationEnv = {
	HARNESS_COLLABORATION_OWNER: 'acme-labs',
	HARNESS_COLLABORATION_REPO: 'harness-workspace',
	HARNESS_COLLABORATION_REPOSITORY_ID: '812405173',
	HARNESS_COLLABORATION_INSTALLATION_ID: '47352811'
};

export function collaborationGithubFixture() {
	const repository = {
		id: Number(collaborationEnv.HARNESS_COLLABORATION_REPOSITORY_ID),
		installationId: Number(collaborationEnv.HARNESS_COLLABORATION_INSTALLATION_ID),
		owner: collaborationEnv.HARNESS_COLLABORATION_OWNER,
		name: collaborationEnv.HARNESS_COLLABORATION_REPO,
		private: false
	};
	const access = vi
		.spyOn(GithubOwnerService.prototype, 'authorizeRepository')
		.mockResolvedValue(repository);
	const tokens = vi
		.spyOn(InstallationTokenService.prototype, 'token')
		.mockResolvedValue('fixture-read-token');
	const github = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, options) => {
		expect(options?.method).toBe('GET');
		const url = new URL(String(input));
		const root = '/repos/acme-labs/harness-workspace';
		expect(url.origin).toBe('https://api.github.com');
		if (url.pathname === root) return Response.json(repository);
		if (url.pathname === root + '/git/ref/heads/main')
			return Response.json({ ref: 'refs/heads/main', object: { sha: commit } });
		if (url.pathname === root + '/git/commits/' + commit)
			return Response.json({ sha: commit, tree: { sha: tree } });
		throw new Error('Unexpected GitHub source request');
	});
	return { repository, access, tokens, github };
}
