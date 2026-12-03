import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { deployFixture } from '../support/scripted-deploy/fixture';
import { chmodSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
	DeployManifestValidator,
	manifestDigest,
	type DeployRegistry
} from '../../src/validators/execution-runtimes/DeployManifestValidator';
import type { Cases } from './validator.execution-runtimes-deploy-manifest.test.types';

const unit = 'validator.execution-runtimes-deploy-manifest';
const readSymbol = 'DeployManifestValidator.read';

function record(symbol: string, state: string, cases: Cases): boolean {
	return recordExampleCases(
		{ unitId: unit, symbol, state, evidence: 'examples-cases', file: state + '.json' },
		cases
	);
}

function editRegistry(file: string, mutate: (registry: DeployRegistry) => void): void {
	const registry = JSON.parse(readFileSync(file, 'utf8')) as DeployRegistry;
	mutate(registry);
	writeFileSync(file, JSON.stringify(registry));
	chmodSync(file, 0o600);
}

test('read returns a private valid registry', async () => {
	const fixture = await deployFixture();
	try {
		const file = join(fixture.root, 'registry.json');
		const registry = new DeployManifestValidator().read(file);
		expect(registry.schema).toBe(1);
		expect(registry.projects.fixture.image).toBe(fixture.project.image);
		record(readSymbol, 'reads', [
			{
				name: 'private valid registry is returned',
				input: { file: 'registry.json' },
				output: { schema: registry.schema, image: registry.projects.fixture.image }
			}
		]);
	} finally {
		fixture.dispose();
	}
});

test('read refuses shared or symlinked registries', async () => {
	const fixture = await deployFixture();
	try {
		const file = join(fixture.root, 'registry.json');
		const validator = new DeployManifestValidator();
		const message = 'Deployment control files must be regular, owner-only files.';
		chmodSync(file, 0o644);
		expect(() => validator.read(file)).toThrow(message);
		chmodSync(file, 0o600);
		const link = join(fixture.root, 'link.json');
		symlinkSync(file, link);
		expect(() => validator.read(link)).toThrow(message);
		record(readSymbol, 'private-file', [
			{ name: 'group-readable registry is refused', input: { mode: '0644' }, error: message },
			{ name: 'symlinked registry is refused', input: { file: 'link.json' }, error: message }
		]);
	} finally {
		fixture.dispose();
	}
});

test('read refuses unparseable JSON', async () => {
	const fixture = await deployFixture();
	try {
		const file = join(fixture.root, 'registry.json');
		writeFileSync(file, 'not json');
		chmodSync(file, 0o600);
		const message = 'Invalid or missing deployment JSON.';
		expect(() => new DeployManifestValidator().read(file)).toThrow(message);
		record(readSymbol, 'bad-json', [
			{ name: 'unparseable registry is refused', input: { body: 'not json' }, error: message }
		]);
	} finally {
		fixture.dispose();
	}
});

test('read lists failing schema paths', async () => {
	const fixture = await deployFixture();
	try {
		const file = join(fixture.root, 'registry.json');
		const validator = new DeployManifestValidator();
		editRegistry(file, (registry) => {
			(registry as { schema: number }).schema = 2;
		});
		const schemaMessage = 'Invalid deploy registry: schema';
		expect(() => validator.read(file)).toThrow(schemaMessage);
		editRegistry(file, (registry) => {
			(registry as { schema: number }).schema = 1;
			const staging = registry.projects.fixture.targets.staging;
			registry.projects.fixture.targets.preprod = { ...staging, id: 'preprod' };
		});
		const targetsMessage = 'Invalid deploy registry: projects.fixture.targets';
		expect(() => validator.read(file)).toThrow(targetsMessage);
		record(readSymbol, 'schema-paths', [
			{ name: 'schema 2 is refused', input: { schema: 2 }, error: schemaMessage },
			{
				name: 'duplicate preprod route is refused',
				input: { preprodRoute: 'staging' },
				error: targetsMessage
			}
		]);
	} finally {
		fixture.dispose();
	}
});

test('read requires distinct approval and reviewer keys', async () => {
	const fixture = await deployFixture();
	try {
		const file = join(fixture.root, 'registry.json');
		editRegistry(file, (registry) => {
			registry.daniel.publicKey = registry.stageAuthority.publicKey;
		});
		expect(() => new DeployManifestValidator().read(file)).toThrow(/^Invalid deploy registry: /);
		record(readSymbol, 'distinct-keys', [
			{
				name: 'shared daniel and stage key is refused',
				input: { daniel: 'stage-key' },
				error: 'Invalid deploy registry: '
			}
		]);
	} finally {
		fixture.dispose();
	}
});

test('read requires safe broker and tracker executables', async () => {
	const fixture = await deployFixture();
	try {
		const file = join(fixture.root, 'registry.json');
		const validator = new DeployManifestValidator();
		const message = 'Invalid deployment control executable.';
		chmodSync(join(fixture.root, 'broker'), 0o722);
		expect(() => validator.read(file)).toThrow(message);
		chmodSync(join(fixture.root, 'broker'), 0o700);
		editRegistry(file, (registry) => {
			registry.broker = fixture.root;
		});
		expect(() => validator.read(file)).toThrow(message);
		record(readSymbol, 'executables', [
			{ name: 'group-writable broker is refused', input: { mode: '0722' }, error: message },
			{ name: 'directory as broker is refused', input: { broker: 'directory' }, error: message }
		]);
	} finally {
		fixture.dispose();
	}
});

test('manifestDigest ignores local paths but covers script content', async () => {
	const fixture = await deployFixture();
	try {
		const before = manifestDigest(fixture.project);
		expect(before).toMatch(/^[a-f0-9]{64}$/);
		expect(manifestDigest({ ...fixture.project, checkout: '/elsewhere' })).toBe(before);
		writeFileSync(join(fixture.root, 'scripts/deploy.sh'), '# changed');
		const after = manifestDigest(fixture.project);
		expect(after).not.toBe(before);
		record('manifestDigest', 'digest-portable', [
			{ name: 'digest is a sha256 hex string', input: { phase: 'initial' }, output: before },
			{
				name: 'local checkout path does not change the digest',
				input: { checkout: '/elsewhere' },
				output: before
			},
			{
				name: 'changed deploy script changes the digest',
				input: { script: 'scripts/deploy.sh' },
				output: after
			}
		]);
	} finally {
		fixture.dispose();
	}
});

test('manifestDigest refuses linked scripts', async () => {
	const fixture = await deployFixture();
	try {
		const file = join(fixture.root, 'registry.json');
		symlinkSync(file, join(fixture.root, 'scripts/linked.sh'));
		const message = 'Deployment scripts must be regular files within the reviewed adapter root.';
		const project = {
			...fixture.project,
			scripts: { ...fixture.project.scripts, deploy: 'scripts/linked.sh' }
		};
		expect(() => manifestDigest(project)).toThrow(message);
		record('manifestDigest', 'script-escape', [
			{
				name: 'symlinked deploy script is refused',
				input: { deploy: 'scripts/linked.sh' },
				error: message
			}
		]);
	} finally {
		fixture.dispose();
	}
});
