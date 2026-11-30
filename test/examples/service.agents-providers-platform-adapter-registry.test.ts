import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { PlatformAdapterRegistryService } from '../../src/services/agents-providers/PlatformAdapterRegistryService';
import type { PlatformAdapter } from '../../src/core/agents-providers/platformAdapter.types';

const unitId = 'service.agents-providers-platform-adapter-registry';
const symbol = 'PlatformAdapterRegistryService';
const badKeys = ['', 'Slack', '-a', 'a_b', 'a b', 'a'.repeat(65)];
const goodKeys = ['a'.repeat(64), '0-x'];
const positions = ['platform', 'installationId'] as const;

function adapter(): PlatformAdapter {
	return {} as PlatformAdapter;
}

function target(state: string) {
	return { unitId, symbol, state, evidence: 'examples-cases', file: `${state}.json` };
}

/** Captures a successful result (undefined becomes null) or the TypeError message it threw. */
function outcomeOf(run: () => unknown): { output: unknown } | { error: string } {
	try {
		return { output: run() ?? null };
	} catch (caught) {
		if (!(caught instanceof TypeError)) throw caught;
		return { error: caught.message };
	}
}

/** Names the adapter by identity so recorded output stays readable for the two empty fakes. */
function labelOf(value: unknown, a: PlatformAdapter, b: PlatformAdapter): string {
	if (value === a) return 'a';
	if (value === b) return 'b';
	return 'unknown';
}

/** Places a probe value in one key position, keeping the other key valid. */
function bindingFor(position: (typeof positions)[number], value: string) {
	return position === 'platform'
		? { platform: value, installationId: 'main' }
		: { platform: 'slack', installationId: value };
}

test('register-resolve: registered bindings resolve to their own adapter', () => {
	const a = adapter();
	const b = adapter();
	const registry = new PlatformAdapterRegistryService();
	const slackMain = outcomeOf(() => registry.register('slack', 'main', a));
	const slackOther = outcomeOf(() => registry.register('slack', 'other', b));
	const discordMain = outcomeOf(() => registry.register('discord', 'main', b));
	expect(registry.resolve('slack', 'main')).toBe(a);
	expect(registry.resolve('slack', 'other')).toBe(b);
	expect(discordMain).toEqual({ output: null });
	const resolvedMain = outcomeOf(() => labelOf(registry.resolve('slack', 'main'), a, b));
	const resolvedOther = outcomeOf(() => labelOf(registry.resolve('slack', 'other'), a, b));
	recordExampleCases(target('register-resolve'), [
		{
			name: 'slack main is registered',
			input: { platform: 'slack', installationId: 'main' },
			...slackMain
		},
		{
			name: 'slack other is registered',
			input: { platform: 'slack', installationId: 'other' },
			...slackOther
		},
		{
			name: 'discord main with b is accepted',
			input: { platform: 'discord', installationId: 'main' },
			...discordMain
		},
		{
			name: 'slack main resolves to adapter a',
			input: { platform: 'slack', installationId: 'main' },
			...resolvedMain
		},
		{
			name: 'slack other resolves to adapter b',
			input: { platform: 'slack', installationId: 'other' },
			...resolvedOther
		}
	]);
});

test('invalid-binding: keys that break the pattern are rejected', () => {
	const a = adapter();
	const rejected = positions.flatMap((position) =>
		badKeys.map((value, index) => {
			const { platform, installationId } = bindingFor(position, value);
			const outcome = outcomeOf(() =>
				new PlatformAdapterRegistryService().register(platform, installationId, a)
			);
			expect(outcome).toEqual({ error: 'Invalid platform adapter binding.' });
			return {
				name: `${position} sample ${index + 1} is rejected`,
				input: { platform, installationId },
				...outcome
			};
		})
	);
	const accepted = positions.flatMap((position) =>
		goodKeys.map((value, index) => {
			const { platform, installationId } = bindingFor(position, value);
			const registry = new PlatformAdapterRegistryService();
			const outcome = outcomeOf(() => registry.register(platform, installationId, a));
			expect(outcome).toEqual({ output: null });
			expect(registry.resolve(platform, installationId)).toBe(a);
			return {
				name: `${position} sample ${index + 1} is accepted`,
				input: { platform, installationId },
				...outcome
			};
		})
	);
	recordExampleCases(target('invalid-binding'), [...rejected, ...accepted]);
});

test('duplicate-rejected: a bound installation cannot be rebound', () => {
	const a = adapter();
	const b = adapter();
	const registry = new PlatformAdapterRegistryService();
	const key = { platform: 'slack', installationId: 'main' };
	const first = outcomeOf(() => registry.register('slack', 'main', a));
	const duplicate = outcomeOf(() => registry.register('slack', 'main', b));
	expect(duplicate).toEqual({ error: 'Platform adapter is already bound.' });
	expect(registry.resolve('slack', 'main')).toBe(a);
	const resolved = outcomeOf(() => labelOf(registry.resolve('slack', 'main'), a, b));
	recordExampleCases(target('duplicate-rejected'), [
		{ name: 'first bind is accepted', input: key, ...first },
		{ name: 'rebind with b is rejected', input: key, ...duplicate },
		{ name: 'original adapter still resolves', input: key, ...resolved }
	]);
});

test('unknown-unavailable: unbound lookups throw and registries do not share bindings', () => {
	const a = adapter();
	const b = adapter();
	const empty = new PlatformAdapterRegistryService();
	const emptyLookup = outcomeOf(() => labelOf(empty.resolve('slack', 'main'), a, b));
	const registry = new PlatformAdapterRegistryService();
	registry.register('slack', 'main', a);
	const otherInstallation = outcomeOf(() => labelOf(registry.resolve('slack', 'x'), a, b));
	const otherPlatform = outcomeOf(() => labelOf(registry.resolve('x', 'main'), a, b));
	const isolated = new PlatformAdapterRegistryService();
	const isolatedLookup = outcomeOf(() => labelOf(isolated.resolve('slack', 'main'), a, b));
	const unavailable = { error: 'Platform adapter binding is unavailable.' };
	expect(emptyLookup).toEqual(unavailable);
	expect(otherInstallation).toEqual(unavailable);
	expect(otherPlatform).toEqual(unavailable);
	expect(isolatedLookup).toEqual(unavailable);
	recordExampleCases(target('unknown-unavailable'), [
		{
			name: 'unbound lookup on a new registry throws',
			input: { platform: 'slack', installationId: 'main' },
			...emptyLookup
		},
		{
			name: 'unbound installation throws',
			input: { platform: 'slack', installationId: 'x' },
			...otherInstallation
		},
		{
			name: 'unbound platform throws',
			input: { platform: 'x', installationId: 'main' },
			...otherPlatform
		},
		{
			name: 'second registry does not share bindings',
			input: { platform: 'slack', installationId: 'main' },
			...isolatedLookup
		}
	]);
});
