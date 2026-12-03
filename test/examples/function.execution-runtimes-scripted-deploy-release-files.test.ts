import { createHash } from 'node:crypto';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'vitest';
import { ExpectedCliError } from '../../src/core/development-tooling/errors';
import { hash, type Release } from '../../src/core/execution-runtimes/scripted-deploy/contracts';
import { verifyArtifact } from '../../src/core/execution-runtimes/scripted-deploy/releaseFiles';
import { DeployRunRepository } from '../../src/repositories/execution-runtimes/DeployRunRepository';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { createTempDirectorySync } from '../support/temporary';

const unitId = 'function.execution-runtimes-scripted-deploy-release-files';

function artifactHash(bytes: string): string {
	return createHash('sha256').update(bytes).digest('hex');
}

function storedArtifact(directory: string, bytes: string) {
	const store = new DeployRunRepository(directory);
	const body: Omit<Release, 'id'> = {
		project: 'web',
		source: 'a'.repeat(40),
		manifest: 'b'.repeat(64),
		image: 'fixture',
		migrations: [],
		artifact: artifactHash(bytes),
		size: Buffer.byteLength(bytes)
	};
	const value = { id: hash(body), ...body };
	const releaseDirectory = store.releaseDirectory(value.id);
	mkdirSync(releaseDirectory, { recursive: true });
	writeFileSync(join(releaseDirectory, 'release.json'), JSON.stringify(value));
	const file = store.artifact(value.id);
	writeFileSync(file, bytes);
	return { store, value, file };
}

test('Returns the artifact path when the stored release matches', async () => {
	const directory = createTempDirectorySync('release-files-');
	try {
		const { store, value, file } = storedArtifact(directory, 'release-bytes');
		const output = await verifyArtifact(store, value);
		expect(output).toBe(file);
		recordExampleCases(
			{
				unitId,
				symbol: 'verifyArtifact',
				state: 'returns-the-artifact-path-when-the-stored-release-matches',
				evidence: 'examples-cases',
				file: 'returns-the-artifact-path-when-the-stored-release-matches.json'
			},
			[{ name: 'matching stored release and artifact bytes', input: { release: value }, output }]
		);
	} finally {
		rmSync(directory, { recursive: true, force: true });
	}
});

test('Refuses a release whose id or bytes changed', async () => {
	const directory = createTempDirectorySync('release-files-');
	try {
		const { store, value, file } = storedArtifact(directory, 'release-bytes');
		const alteredId = { ...value, id: 'f'.repeat(64) };
		const idResult = await verifyArtifact(store, alteredId).then(
			() => ({ rejected: false }),
			(error: unknown) => ({
				rejected: error instanceof ExpectedCliError,
				message: error instanceof Error ? error.message : ''
			})
		);
		expect(idResult).toEqual({
			rejected: true,
			message: 'Stored deployment artifact is missing or has changed.'
		});
		writeFileSync(file, 'release-bytez');
		const bytesResult = await verifyArtifact(store, value).then(
			() => ({ rejected: false }),
			(error: unknown) => ({
				rejected: error instanceof ExpectedCliError,
				message: error instanceof Error ? error.message : ''
			})
		);
		expect(bytesResult).toEqual({
			rejected: true,
			message: 'Stored deployment artifact is missing or has changed.'
		});
		recordExampleCases(
			{
				unitId,
				symbol: 'verifyArtifact',
				state: 'refuses-a-release-whose-id-or-bytes-changed',
				evidence: 'examples-cases',
				file: 'refuses-a-release-whose-id-or-bytes-changed.json'
			},
			[
				{ name: 'release ID changed', input: { release: alteredId }, output: idResult },
				{
					name: 'artifact bytes changed at the same size',
					input: { release: value, bytes: 'release-bytez' },
					output: bytesResult
				}
			]
		);
	} finally {
		rmSync(directory, { recursive: true, force: true });
	}
});

test('Refuses an empty artifact file', async () => {
	const directory = createTempDirectorySync('release-files-');
	try {
		const { store, value, file } = storedArtifact(directory, 'release-bytes');
		writeFileSync(file, '');
		const result = await verifyArtifact(store, value).then(
			() => ({ rejected: false }),
			(error: unknown) => ({
				rejected: error instanceof ExpectedCliError,
				message: error instanceof Error ? error.message : ''
			})
		);
		expect(result).toEqual({
			rejected: true,
			message: 'Stored deployment artifact is missing or has changed.'
		});
		recordExampleCases(
			{
				unitId,
				symbol: 'verifyArtifact',
				state: 'refuses-an-empty-artifact-file',
				evidence: 'examples-cases',
				file: 'refuses-an-empty-artifact-file.json'
			},
			[
				{
					name: 'empty artifact with a nonempty stored release',
					input: { release: value, bytes: '' },
					output: result
				}
			]
		);
	} finally {
		rmSync(directory, { recursive: true, force: true });
	}
});
