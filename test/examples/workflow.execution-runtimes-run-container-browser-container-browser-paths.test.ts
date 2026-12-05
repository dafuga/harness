import { test } from 'vitest';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join, relative, sep } from 'node:path';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { withTempDir } from '../support/temporary';
import { ExpectedCliError } from '../../src/core/development-tooling/errors';
import {
	containerBrowserSources,
	containerBrowserState
} from '../../src/workflows/execution-runtimes/run-container-browser/containerBrowserPaths';

const unitId = 'workflow.execution-runtimes-run-container-browser-container-browser-paths';

/** Renders a path relative to the fixture root, with forward slashes, for stable evidence. */
function relativeTo(root: string, path: string): string {
	return relative(root, path).split(sep).join('/');
}

test('Finds the image sources in an ancestor folder', async () => {
	await withTempDir('container-browser-paths-', async (root) => {
		const image = join(root, 'deploy', 'container-browser');
		const seccomp = join(root, 'deploy', 'vault', 'seccomp.json');
		await mkdir(image, { recursive: true });
		await mkdir(dirname(seccomp), { recursive: true });
		await writeFile(join(image, 'Dockerfile'), 'FROM scratch\n');
		await writeFile(seccomp, '{}\n');

		const from = join(root, 'src', 'deep');
		const output = containerBrowserSources(from);
		expect(output).toEqual({ image, seccomp });

		recordExampleCases(
			{
				unitId,
				symbol: 'containerBrowserSources',
				state: 'finds-sources-in-an-ancestor-folder',
				evidence: 'examples-cases',
				file: 'finds-sources-in-an-ancestor-folder.json'
			},
			[
				{
					name: 'start folder below the checkout resolves both sources',
					input: { from: relativeTo(root, from) },
					output: {
						image: relativeTo(root, output.image),
						seccomp: relativeTo(root, output.seccomp)
					}
				}
			]
		);
	});
});

test('Throws when no ancestor holds the image sources', async () => {
	await withTempDir('container-browser-empty-', async (directory) => {
		let thrown: unknown;
		try {
			containerBrowserSources(directory);
		} catch (error) {
			thrown = error;
		}
		expect(thrown).toBeInstanceOf(ExpectedCliError);
		expect((thrown as ExpectedCliError).message).toBe(
			'Run this from a Harness checkout with deploy/container-browser.'
		);

		recordExampleCases(
			{
				unitId,
				symbol: 'containerBrowserSources',
				state: 'throws-when-no-ancestor-holds-the-image-sources',
				evidence: 'examples-cases',
				file: 'throws-when-no-ancestor-holds-the-image-sources.json'
			},
			[
				{
					name: 'empty directory without sources raises the expected CLI error',
					input: { from: 'empty directory' },
					error: {
						name: (thrown as ExpectedCliError).name,
						message: (thrown as ExpectedCliError).message
					}
				}
			]
		);
	});
});

test('containerBrowserState returns an explicit directory unchanged', () => {
	const explicit = containerBrowserState('work', '/custom/state');
	expect(explicit).toBe('/custom/state');

	const defaulted = containerBrowserState('work');
	const suffix = join('.harness', 'container-browser', 'work');
	expect(defaulted.endsWith(suffix)).toBe(true);

	recordExampleCases(
		{
			unitId,
			symbol: 'containerBrowserState',
			state: 'state-uses-explicit-directory',
			evidence: 'examples-cases',
			file: 'state-uses-explicit-directory.json'
		},
		[
			{
				name: 'explicit directory is returned unchanged',
				input: { profile: 'work', directory: '/custom/state' },
				output: explicit
			},
			{
				name: 'default directory ends with the profile path under the home folder',
				input: { profile: 'work' },
				// The default embeds the home directory, so record a deterministic presence check.
				output: { endsWithProfilePath: defaulted.endsWith(suffix), homeDependent: true }
			}
		]
	);
});
