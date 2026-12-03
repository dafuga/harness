import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { githubRepository } from '../../src/services/planning-collaboration/design-canvas-service/committedCanvas';
import { DesignCanvasError } from '../../packages/reports/src/models/planning-collaboration/DesignCanvasError';

function meta(state: string) {
	return {
		unitId: 'service.planning-collaboration-design-canvas-service-committed-canvas',
		symbol: 'githubRepository',
		state,
		evidence: 'examples-cases',
		file: `${state}.json`
	};
}

function thrownBy(read: () => unknown): unknown {
	try {
		read();
	} catch (error) {
		return error;
	}
	return undefined;
}

function describeError(error: unknown) {
	return error instanceof Error ? { name: error.name, message: error.message } : String(error);
}

test('Converts an SSH remote to its GitHub web address', () => {
	const ssh = githubRepository('git@github.com:acme/widgets.git');
	const web = githubRepository('https://github.com/acme/widgets/');

	expect(ssh).toBe('https://github.com/acme/widgets');
	expect(web).toBe('https://github.com/acme/widgets');
	recordExampleCases(meta('converts-ssh-remote-to-web-address'), [
		{
			name: 'ssh remote with .git suffix',
			input: 'git@github.com:acme/widgets.git',
			output: ssh
		},
		{
			name: 'https remote with trailing slash',
			input: 'https://github.com/acme/widgets/',
			output: web
		}
	]);
});

test('Drops credentials from an HTTPS remote', () => {
	const remote = 'https://user:secret@github.com/acme/widgets.git';
	const result = githubRepository(remote);

	expect(result).toBe('https://github.com/acme/widgets');
	expect(result).not.toContain('secret');
	recordExampleCases(meta('drops-credentials-from-https-remote'), [
		{
			name: 'https remote carrying user and password',
			input: remote,
			output: result
		}
	]);
});

test('Rejects a remote that is not on GitHub', () => {
	const remote = 'https://gitlab.com/acme/widgets.git';
	const error = thrownBy(() => githubRepository(remote));

	expect(error).toBeInstanceOf(DesignCanvasError);
	expect((error as Error).message).toBe('origin is not a GitHub repository.');
	recordExampleCases(meta('rejects-non-github-remote'), [
		{
			name: 'https remote on a different host',
			input: remote,
			error: describeError(error)
		}
	]);
});
