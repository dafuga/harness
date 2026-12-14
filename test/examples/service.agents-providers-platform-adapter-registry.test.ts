import { test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { PlatformAdapterRegistryService } from '../../src/services/agents-providers/PlatformAdapterRegistryService';
import type { PlatformAdapter } from '../../src/core/agents-providers/platformAdapter.types';

const unitId = 'service.agents-providers-platform-adapter-registry';
const symbol = 'PlatformAdapterRegistryService';
const evidence = 'examples-cases';

function fakeAdapter(): PlatformAdapter {
	const adapter: PlatformAdapter = { identity: vi.fn(), send: vi.fn(), subscribe: vi.fn() };
	return adapter;
}

function members(adapter: PlatformAdapter): string[] {
	return Object.keys(adapter).sort();
}

function thrownBy(run: () => unknown): unknown {
	try {
		run();
	} catch (error) {
		return error;
	}
	return undefined;
}

function failure(error: unknown) {
	return error instanceof Error ? { name: error.name, message: error.message } : { name: 'none' };
}

test('Resolves the adapter registered for a platform installation', () => {
	const registry = new PlatformAdapterRegistryService();
	const adapter = fakeAdapter();
	const returned = registry.register('slack', 'acme-1', adapter);
	const resolved = registry.resolve('slack', 'acme-1');

	expect(resolved).toBe(adapter);
	expect(returned).toBeUndefined();
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'resolves-registered-adapter',
			evidence,
			file: 'resolves-registered-adapter.json'
		},
		[
			{
				name: 'an adapter registered under slack and acme-1 resolves to the same object',
				input: { platform: 'slack', installationId: 'acme-1', adapterMembers: members(adapter) },
				output: { members: members(resolved) }
			},
			{
				name: 'register returns no value after binding the adapter',
				input: { platform: 'slack', installationId: 'acme-1' },
				output: { returnsUndefined: returned === undefined }
			}
		]
	);
});

test('Rejects invalid platform or installation keys', () => {
	const registry = new PlatformAdapterRegistryService();
	const adapter = fakeAdapter();
	const badPlatform = thrownBy(() => registry.register('Slack', 'acme-1', adapter));
	const badInstallation = thrownBy(() => registry.register('slack', '-bad', adapter));

	expect(badPlatform).toBeInstanceOf(TypeError);
	expect(badPlatform).toHaveProperty('message', 'Invalid platform adapter binding.');
	expect(badInstallation).toBeInstanceOf(TypeError);
	expect(badInstallation).toHaveProperty('message', 'Invalid platform adapter binding.');
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'rejects-invalid-binding-keys',
			evidence,
			file: 'rejects-invalid-binding-keys.json'
		},
		[
			{
				name: 'an uppercase platform key is rejected as an invalid binding',
				input: { platform: 'Slack', installationId: 'acme-1' },
				error: failure(badPlatform)
			},
			{
				name: 'an installation key that starts with a hyphen is rejected',
				input: { platform: 'slack', installationId: '-bad' },
				error: failure(badInstallation)
			}
		]
	);
});

test('Rejects binding the same installation twice', () => {
	const registry = new PlatformAdapterRegistryService();
	const first = fakeAdapter();
	const second = fakeAdapter();
	registry.register('slack', 'acme-1', first);
	const duplicate = thrownBy(() => registry.register('slack', 'acme-1', second));
	const resolved = registry.resolve('slack', 'acme-1');

	expect(duplicate).toBeInstanceOf(TypeError);
	expect(duplicate).toHaveProperty('message', 'Platform adapter is already bound.');
	expect(resolved).toBe(first);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'rejects-duplicate-binding',
			evidence,
			file: 'rejects-duplicate-binding.json'
		},
		[
			{
				name: 'a second register for a bound installation throws and keeps the first adapter',
				input: { platform: 'slack', installationId: 'acme-1', adapterMembers: members(second) },
				error: failure(duplicate)
			},
			{
				name: 'resolve after the rejected duplicate returns the first adapter',
				input: { platform: 'slack', installationId: 'acme-1' },
				output: { isFirstAdapter: resolved === first }
			}
		]
	);
});

test('Rejects resolving an installation that was never bound', () => {
	const registry = new PlatformAdapterRegistryService();
	const unbound = thrownBy(() => registry.resolve('slack', 'acme-1'));

	expect(unbound).toBeInstanceOf(TypeError);
	expect(unbound).toHaveProperty('message', 'Platform adapter binding is unavailable.');
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'rejects-unknown-binding-on-resolve',
			evidence,
			file: 'rejects-unknown-binding-on-resolve.json'
		},
		[
			{
				name: 'resolving on a fresh registry throws because no adapter is bound',
				input: { platform: 'slack', installationId: 'acme-1' },
				error: failure(unbound)
			}
		]
	);
});
