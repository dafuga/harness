import { afterEach, test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildRelease } from '../../src/core/execution-runtimes/scripted-deploy/releaseFiles';
import { hash } from '../../src/core/execution-runtimes/scripted-deploy/contracts';

const mocks = vi.hoisted(() => ({
	run: vi.fn(),
	exportSource: vi.fn(),
	prepareDeployInputs: vi.fn()
}));

vi.mock('../../src/core/execution-runtimes/scripted-deploy/sourceInputs', () => ({
	exportSource: mocks.exportSource,
	prepareDeployInputs: mocks.prepareDeployInputs
}));

vi.mock('../../src/adapters/execution-runtimes/DeployDockerAdapter', () => ({
	DeployDockerAdapter: class {
		run = mocks.run;
	}
}));

const unitId = 'function.execution-runtimes-scripted-deploy-release-files';
const symbol = 'buildRelease';
const T = { node: 'v24.0.0', bun: '1.2.0', wrangler: '4.0.0', gcloud: '500.0.0' };
const config = { toolchain: T, image: 'sha256:' + '1'.repeat(64) } as never;
const spec = { project: 'fake', source: 'a'.repeat(40), manifest: 'b'.repeat(64) };
const roots: string[] = [];

function sha256(value: string): string {
	return createHash('sha256').update(value).digest('hex');
}

function writeArtifact(_step: string, volumes: Record<string, string>) {
	writeFileSync(join(volumes['/out'], 'artifact.tar'), 'payload');
	return { ...T, migrations: [] };
}

function arrange() {
	const root = mkdtempSync(join(tmpdir(), 'deploy-release-'));
	roots.push(root);
	mocks.exportSource.mockReset();
	mocks.exportSource.mockResolvedValue(undefined);
	mocks.prepareDeployInputs.mockReset();
	mocks.prepareDeployInputs.mockResolvedValue('/fake/deps');
	mocks.run.mockReset();
	mocks.run.mockImplementation(writeArtifact);
	const store = {
		root,
		releaseDirectory: (id: string) => join(root, 'releases', id),
		artifact: (id: string) => join(root, 'releases', id, 'artifact.tar'),
		getRelease: (id: string) =>
			JSON.parse(readFileSync(join(root, 'releases', id, 'release.json'), 'utf8'))
	} as never;
	return { root, store };
}

afterEach(() => {
	for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

test('builds, hashes and stores the artifact under its release ID', async () => {
	const { root, store } = arrange();
	const r = await buildRelease(store, config, spec);
	const body = {
		...spec,
		image: config.image,
		migrations: [],
		artifact: sha256('payload'),
		size: 7
	};
	expect(r).toEqual({ id: hash(body), ...body });
	expect(store.getRelease(r.id)).toEqual(r);
	expect(readFileSync(store.artifact(r.id), 'utf8')).toBe('payload');
	expect(readdirSync(join(root, 'releases'))).toEqual([r.id]);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'stores-release',
			evidence: 'examples-cases',
			file: 'stores-release.json'
		},
		[{ name: 'stored release keeps its hashed id', input: spec, output: r }]
	);
});

test('exports the pinned source and runs the docker build with three mounts', async () => {
	const { store } = arrange();
	await buildRelease(store, config, spec);
	expect(mocks.exportSource).toHaveBeenCalledWith(
		config,
		spec.source,
		expect.stringMatching(/building-.*\/source\.tar$/)
	);
	const sourceTar = mocks.exportSource.mock.calls[0][2];
	expect(mocks.run).toHaveBeenCalledWith(
		'build',
		{
			'/source': sourceTar,
			'/out': expect.stringMatching(/\/out$/),
			'/deps': '/fake/deps'
		},
		{ source: spec.source }
	);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'build-inputs',
			evidence: 'examples-cases',
			file: 'build-inputs.json'
		},
		[{ name: 'build receives source and out mounts', input: spec, output: null }]
	);
});

test('an unexpected toolchain is rejected and nothing is stored', async () => {
	const { root, store } = arrange();
	mocks.run.mockReset();
	mocks.run.mockImplementation(() => ({ ...T, bun: '9.9.9', migrations: [] }));
	const failure = buildRelease(store, config, spec);
	await expect(failure).rejects.toMatchObject({
		name: 'ExpectedCliError',
		message:
			'Built release used an unexpected deploy toolchain: ' + JSON.stringify({ ...T, bun: '9.9.9' })
	});
	expect(readdirSync(join(root, 'releases'))).toEqual([]);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'toolchain-mismatch',
			evidence: 'examples-cases',
			file: 'toolchain-mismatch.json'
		},
		[{ name: 'unexpected bun version is refused', input: spec, error: 'ExpectedCliError' }]
	);
});

test('an empty or non-file artifact is rejected', async () => {
	const { root, store } = arrange();
	mocks.run.mockReset();
	mocks.run.mockImplementation((_step: string, volumes: Record<string, string>) => {
		writeFileSync(join(volumes['/out'], 'artifact.tar'), '');
		return { ...T, migrations: [] };
	});
	await expect(buildRelease(store, config, spec)).rejects.toMatchObject({
		message: 'Deployment build did not produce a regular artifact.'
	});
	expect(readdirSync(join(root, 'releases'))).toEqual([]);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'empty-artifact',
			evidence: 'examples-cases',
			file: 'empty-artifact.json'
		},
		[{ name: 'empty artifact is refused', input: spec, error: 'regular artifact' }]
	);
});

test('rebuilding an identical release verifies the stored copy', async () => {
	const { root, store } = arrange();
	const first = await buildRelease(store, config, spec);
	const second = await buildRelease(store, config, spec);
	expect(second).toEqual(first);
	expect(readdirSync(join(root, 'releases'))).toEqual([first.id]);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'rebuild-same',
			evidence: 'examples-cases',
			file: 'rebuild-same.json'
		},
		[{ name: 'identical rebuild returns same release', input: spec, output: second }]
	);
});

test('a changed stored artifact fails the identical rebuild', async () => {
	const { store } = arrange();
	const first = await buildRelease(store, config, spec);
	writeFileSync(store.artifact(first.id), 'PAYLOAD');
	await expect(buildRelease(store, config, spec)).rejects.toMatchObject({
		message: 'Stored deployment artifact is missing or has changed.'
	});
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'rebuild-tampered',
			evidence: 'examples-cases',
			file: 'rebuild-tampered.json'
		},
		[{ name: 'tampered artifact fails rebuild', input: spec, error: 'has changed' }]
	);
});
