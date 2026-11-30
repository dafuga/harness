import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	containerBrowserSources,
	containerBrowserState
} from '../../src/workflows/execution-runtimes/run-container-browser/containerBrowserPaths';

const EXPECTED_MESSAGE = 'Run this from a Harness checkout with deploy/container-browser.';

/** Creates a temp checkout with the Dockerfile and seccomp profile; `omit` removes one of them. */
function makeCheckout(omit?: 'Dockerfile' | 'seccomp'): string {
	const root = mkdtempSync(join(tmpdir(), 'container-browser-paths-'));
	mkdirSync(join(root, 'deploy', 'container-browser'), { recursive: true });
	mkdirSync(join(root, 'deploy', 'vault'), { recursive: true });
	if (omit !== 'Dockerfile')
		writeFileSync(join(root, 'deploy', 'container-browser', 'Dockerfile'), 'FROM scratch\n');
	if (omit !== 'seccomp') writeFileSync(join(root, 'deploy', 'vault', 'seccomp.json'), '{}\n');
	return root;
}

/** Relative form of the sources so recorded output does not depend on the temp directory. */
function relativeSources(root: string, from: string) {
	const { image, seccomp } = containerBrowserSources(from);
	return { image: relative(root, image), seccomp: relative(root, seccomp) };
}

/** Captures a thrown error as plain data for recording. */
function captureError(call: () => unknown): { name: string; message: string } | undefined {
	try {
		call();
	} catch (caught) {
		const error = caught as Error;
		return { name: error.name, message: error.message };
	}
	return undefined;
}

test('containerBrowserSources walks up from a nested directory', () => {
	const root = makeCheckout();
	try {
		const nested = join(root, 'a', 'b');
		mkdirSync(nested, { recursive: true });
		const expected = {
			image: join(root, 'deploy', 'container-browser'),
			seccomp: join(root, 'deploy', 'vault', 'seccomp.json')
		};
		expect(containerBrowserSources(nested)).toEqual(expected);
		expect(containerBrowserSources(root)).toEqual(expected);
		recordExampleCases(
			{
				unitId: 'workflow.execution-runtimes-run-container-browser-container-browser-paths',
				symbol: 'containerBrowserSources',
				state: 'walks-up',
				evidence: 'examples-cases',
				file: 'walks-up.json'
			},
			[
				{
					name: 'nested directory finds checkout sources',
					input: 'a/b',
					output: relativeSources(root, nested)
				},
				{
					name: 'checkout root finds the same sources',
					input: '.',
					output: relativeSources(root, root)
				}
			]
		);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test('containerBrowserSources requires both the Dockerfile and seccomp profile', () => {
	const missingSeccomp = makeCheckout('seccomp');
	const missingDockerfile = makeCheckout('Dockerfile');
	try {
		const seccompError = captureError(() => containerBrowserSources(missingSeccomp));
		const dockerfileError = captureError(() => containerBrowserSources(missingDockerfile));
		expect(seccompError).toEqual({ name: 'ExpectedCliError', message: EXPECTED_MESSAGE });
		expect(dockerfileError).toEqual({ name: 'ExpectedCliError', message: EXPECTED_MESSAGE });
		recordExampleCases(
			{
				unitId: 'workflow.execution-runtimes-run-container-browser-container-browser-paths',
				symbol: 'containerBrowserSources',
				state: 'needs-both',
				evidence: 'examples-cases',
				file: 'needs-both.json'
			},
			[
				{
					name: 'missing seccomp profile is rejected',
					input: 'deploy/container-browser/Dockerfile only',
					error: seccompError
				},
				{
					name: 'missing Dockerfile is rejected',
					input: 'deploy/vault/seccomp.json only',
					error: dockerfileError
				}
			]
		);
	} finally {
		rmSync(missingSeccomp, { recursive: true, force: true });
		rmSync(missingDockerfile, { recursive: true, force: true });
	}
});

test('containerBrowserState defaults under the home directory without touching disk', () => {
	const root = makeCheckout();
	const defaultState = join(homedir(), '.harness', 'container-browser', 'work');
	try {
		const existedBefore = existsSync(defaultState);
		const defaulted = containerBrowserState('work');
		const overridden = containerBrowserState('work', '/fake/dir');
		expect(defaulted).toBe(defaultState);
		expect(overridden).toBe('/fake/dir');
		expect(existsSync(defaultState)).toBe(existedBefore);
		recordExampleCases(
			{
				unitId: 'workflow.execution-runtimes-run-container-browser-container-browser-paths',
				symbol: 'containerBrowserSources',
				state: 'state-default',
				evidence: 'examples-cases',
				file: 'state-default.json'
			},
			[
				{
					name: 'profile defaults under the home directory',
					input: 'work',
					output: relative(homedir(), defaulted)
				},
				{
					name: 'explicit directory is returned unchanged',
					input: { profile: 'work', directory: '/fake/dir' },
					output: overridden
				}
			]
		);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});
