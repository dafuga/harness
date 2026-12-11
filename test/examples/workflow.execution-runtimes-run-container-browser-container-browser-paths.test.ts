import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import {
	containerBrowserSources,
	containerBrowserState
} from '../../src/workflows/execution-runtimes/run-container-browser/containerBrowserPaths';

function makeCheckout(): string {
	const root = mkdtempSync(join(tmpdir(), 'container-browser-paths-'));
	mkdirSync(join(root, 'deploy', 'container-browser'), { recursive: true });
	mkdirSync(join(root, 'deploy', 'vault'), { recursive: true });
	writeFileSync(join(root, 'deploy', 'container-browser', 'Dockerfile'), 'FROM scratch\n');
	writeFileSync(join(root, 'deploy', 'vault', 'seccomp.json'), '{}\n');
	return root;
}

function expectedSources(root: string) {
	return {
		image: join(root, 'deploy', 'container-browser'),
		seccomp: join(root, 'deploy', 'vault', 'seccomp.json')
	};
}

function errorFrom(call: () => unknown): { name: string; message: string } | undefined {
	try {
		call();
	} catch (caught) {
		return caught as { name: string; message: string };
	}
	return undefined;
}

test('sources are found from a nested directory', () => {
	const root = makeCheckout();
	try {
		const nested = join(root, 'a', 'b');
		mkdirSync(nested, { recursive: true });
		const fromNested = containerBrowserSources(nested);
		const fromRoot = containerBrowserSources(root);
		expect(fromNested).toEqual(expectedSources(root));
		expect(fromRoot).toEqual(expectedSources(root));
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
					name: 'nested directory resolves to the checkout sources',
					input: { from: 'root/a/b' },
					output: fromNested
				}
			]
		);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test('both the Dockerfile and seccomp profile are required', () => {
	const root = makeCheckout();
	try {
		rmSync(join(root, 'deploy', 'vault', 'seccomp.json'));
		const error = errorFrom(() => containerBrowserSources(root));
		expect(error?.name).toBe('ExpectedCliError');
		expect(error?.message).toBe('Run this from a Harness checkout with deploy/container-browser.');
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
					name: 'missing seccomp profile is refused',
					input: { missing: 'deploy/vault/seccomp.json' },
					output: { name: error?.name, message: error?.message }
				}
			]
		);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test('the state directory defaults under the home directory', () => {
	const root = makeCheckout();
	try {
		const defaulted = containerBrowserState('work');
		const existedBefore = existsSync(defaulted);
		expect(defaulted).toBe(join(homedir(), '.harness', 'container-browser', 'work'));
		expect(containerBrowserState('work', '/fake/dir')).toBe('/fake/dir');
		expect(existsSync(defaulted)).toBe(existedBefore);
		recordExampleCases(
			{
				unitId: 'workflow.execution-runtimes-run-container-browser-container-browser-paths',
				symbol: 'containerBrowserState',
				state: 'state-default',
				evidence: 'examples-cases',
				file: 'state-default.json'
			},
			[
				{
					name: 'profile defaults under the home directory',
					input: { profile: 'work' },
					output: { path: defaulted }
				}
			]
		);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});
