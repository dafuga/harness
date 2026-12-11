import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { PlatformAdapterRegistryService } from '../../src/services/agents-providers/PlatformAdapterRegistryService';
import type { PlatformAdapter } from '../../src/core/agents-providers/platformAdapter.types';

const invalidMessage = 'Invalid platform adapter binding.';
const duplicateMessage = 'Platform adapter is already bound.';
const unavailableMessage = 'Platform adapter binding is unavailable.';

function makeAdapters() {
	return {
		a: {} as PlatformAdapter,
		b: {} as PlatformAdapter
	};
}

function record(state: string, cases: Parameters<typeof recordExampleCases>[1]) {
	return recordExampleCases(
		{
			unitId: 'service.agents-providers-platform-adapter-registry',
			symbol: 'PlatformAdapterRegistryService',
			state,
			evidence: 'examples-cases',
			file: `${state}.json`
		},
		cases
	);
}

const invalidValues = ['', 'Slack', '-a', 'a_b', 'a b', 'a'.repeat(65)];

test('registered bindings resolve to their own adapter', () => {
	const { a, b } = makeAdapters();
	const registry = new PlatformAdapterRegistryService();
	registry.register('slack', 'main', a);
	registry.register('slack', 'other', b);
	registry.register('discord', 'main', b);
	expect(registry.resolve('slack', 'main')).toBe(a);
	expect(registry.resolve('slack', 'other')).toBe(b);
	expect(registry.resolve('discord', 'main')).toBe(b);
	record('register-resolve', [
		{ name: 'slack main resolves to its adapter', input: ['slack', 'main'], output: 'adapter-a' },
		{ name: 'slack other resolves to its adapter', input: ['slack', 'other'], output: 'adapter-b' },
		{ name: 'discord main may reuse an adapter', input: ['discord', 'main'], output: 'adapter-b' }
	]);
});

test('keys that break the pattern are rejected', () => {
	const { a } = makeAdapters();
	const registry = new PlatformAdapterRegistryService();
	for (const value of invalidValues) {
		expect(() => registry.register(value, 'main', a)).toThrow(new TypeError(invalidMessage));
		expect(() => registry.register('slack', value, a)).toThrow(new TypeError(invalidMessage));
	}
	expect(() => registry.register('a'.repeat(64), 'main', a)).not.toThrow();
	expect(() => registry.register('slack', '0-x', a)).not.toThrow();
	record('invalid-binding', [
		{
			name: 'invalid platform and installation keys throw',
			input: invalidValues,
			error: invalidMessage
		},
		{ name: 'maximum-length key is accepted', input: 'a'.repeat(64), output: 'accepted' },
		{ name: 'digit-led key with hyphen is accepted', input: '0-x', output: 'accepted' }
	]);
});

test('a bound installation cannot be rebound', () => {
	const { a, b } = makeAdapters();
	const registry = new PlatformAdapterRegistryService();
	registry.register('slack', 'main', a);
	expect(() => registry.register('slack', 'main', b)).toThrow(new TypeError(duplicateMessage));
	expect(registry.resolve('slack', 'main')).toBe(a);
	record('duplicate-rejected', [
		{
			name: 'rebinding an installation throws',
			input: ['slack', 'main'],
			error: duplicateMessage
		},
		{ name: 'original adapter still resolves', input: ['slack', 'main'], output: 'adapter-a' }
	]);
});

test('unbound lookups throw and registries do not share bindings', () => {
	const { a } = makeAdapters();
	const registry = new PlatformAdapterRegistryService();
	expect(() => registry.resolve('slack', 'main')).toThrow(new TypeError(unavailableMessage));
	registry.register('slack', 'main', a);
	expect(() => registry.resolve('slack', 'x')).toThrow(new TypeError(unavailableMessage));
	expect(() => registry.resolve('x', 'main')).toThrow(new TypeError(unavailableMessage));
	const other = new PlatformAdapterRegistryService();
	expect(() => other.resolve('slack', 'main')).toThrow(new TypeError(unavailableMessage));
	record('unknown-unavailable', [
		{ name: 'empty registry lookup throws', input: ['slack', 'main'], error: unavailableMessage },
		{ name: 'unknown installation throws', input: ['slack', 'x'], error: unavailableMessage },
		{ name: 'unknown platform throws', input: ['x', 'main'], error: unavailableMessage },
		{
			name: 'second registry does not share bindings',
			input: ['slack', 'main'],
			error: unavailableMessage
		}
	]);
});
