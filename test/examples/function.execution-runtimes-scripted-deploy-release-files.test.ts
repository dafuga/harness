import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'vitest';
import { ExpectedCliError } from '../../src/core/development-tooling/errors';
import { hash, type Release } from '../../src/core/execution-runtimes/scripted-deploy/contracts';
import { verifyArtifact } from '../../src/core/execution-runtimes/scripted-deploy/releaseFiles';
import type { DeployRunRepository } from '../../src/repositories/execution-runtimes/DeployRunRepository';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';

const unitId = 'function.execution-runtimes-scripted-deploy-release-files';

function artifactHash(bytes: string): string {
	return createHash('sha256').update(bytes).digest('hex');
}

function repository(file: string, value: object): DeployRunRepository {
	return {
		artifact: () => file,
		getRelease: () => value
	} as DeployRunRepository;
}

test('Returns the artifact path when the stored release matches', async () => {
	const directory = mkdtempSync(join(tmpdir(), 'release-files-'));
	try {
		const file = join(directory, 'artifact.tar');
		writeFileSync(file, 'release-bytes');
		const body = { project: 'web', artifact: artifactHash('release-bytes'), size: 13 };
		const value = { id: hash(body), ...body };
		const store = repository(file, value);
		const output = await verifyArtifact(store, value as Release);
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
	const directory = mkdtempSync(join(tmpdir(), 'release-files-'));
	try {
		const file = join(directory, 'artifact.tar');
		writeFileSync(file, 'release-bytes');
		const body = { project: 'web', artifact: artifactHash('release-bytes'), size: 13 };
		const value = { id: hash(body), ...body };
		const alteredId = { ...value, id: 'f'.repeat(64) };
		const idStore = repository(file, alteredId);
		const idResult = await verifyArtifact(idStore, alteredId as Release).then(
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
		const bytesStore = repository(file, value);
		const bytesResult = await verifyArtifact(bytesStore, value as Release).then(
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
	const directory = mkdtempSync(join(tmpdir(), 'release-files-'));
	try {
		const file = join(directory, 'artifact.tar');
		writeFileSync(file, '');
		const body = { project: 'web', artifact: 'a'.repeat(64), size: 0 };
		const value = { id: hash(body), ...body };
		const store = repository(file, value);
		const result = await verifyArtifact(store, value as Release).then(
			() => ({ rejected: false }),
			(error: unknown) => ({
				rejected: error instanceof ExpectedCliError,
				message: error instanceof Error ? error.message : ''
			})
		);
		expect(result).toEqual({
			rejected: true,
			message: 'Deployment build did not produce a regular artifact.'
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
					name: 'empty artifact with a zero size manifest',
					input: { release: value },
					output: result
				}
			]
		);
	} finally {
		rmSync(directory, { recursive: true, force: true });
	}
});
