import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { vaultEgressRules } from '../../src/utils/accounts-access/vaultEgressRules';
import type { VaultEgressInput } from '../../src/utils/accounts-access/vaultEgressRules.types';

const unitId = 'function.accounts-access-vault-egress-rules';
const symbol = 'vaultEgressRules';
const evidence = 'examples-cases';
const base: VaultEgressInput = {
	origins: ['https://console.example.test'],
	redirects: ['https://sso.example.test', 'https://console.example.test'],
	proxyUid: 1100,
	browserUid: 1200,
	proxyPort: 3128,
	resolver: '10.0.0.53'
};
const USERS = 'Egress rules need distinct nonroot proxy and browser users.';
const PORT = 'The egress proxy port must be an unprivileged TCP port.';
const RESOLVER = 'The resolver must be an IPv4 address.';
const ORIGINS = 'Egress rules need at least one origin.';

function recordCases(state: string, cases: Parameters<typeof recordExampleCases>[1]): void {
	recordExampleCases({ unitId, symbol, state, evidence, file: `${state}.json` }, cases);
}

function rejection(name: string, input: VaultEgressInput, message: string) {
	expect(() => vaultEgressRules(input)).toThrow(
		expect.objectContaining({ name: 'ExpectedCliError', message })
	);
	return { name, input, error: message };
}

function acceptance(name: string, input: VaultEgressInput) {
	return { name, input, output: vaultEgressRules(input) };
}

test('Renders the exact drop-by-default ruleset', () => {
	const result = vaultEgressRules(base);
	expect(result.nftables).toBe(
		[
			'flush ruleset',
			'table inet vault_egress {',
			'\tchain output {',
			'\t\ttype filter hook output priority 0; policy drop;',
			'\t\tct state established,related accept',
			'\t\toif "lo" meta skuid 1200 tcp dport 3128 accept',
			'\t\toif "lo" meta skuid 1100 accept',
			'\t\tmeta skuid 1100 ip daddr 10.0.0.53 udp dport 53 accept',
			'\t\tmeta skuid 1100 ip daddr 10.0.0.53 tcp dport 53 accept',
			'\t\tmeta skuid 1100 tcp dport 443 accept',
			'\t}',
			'}',
			''
		].join('\n')
	);
	recordCases('full-ruleset', [
		acceptance('base origins render the drop-by-default ruleset', base)
	]);
});

test('Deduplicates and sorts proxy hosts across origins and redirects', () => {
	const input: VaultEgressInput = {
		...base,
		origins: ['https://z.example.test', 'https://a.example.test'],
		redirects: ['https://m.example.test', 'https://a.example.test']
	};
	expect(vaultEgressRules(input).proxyHosts).toEqual([
		'a.example.test',
		'm.example.test',
		'z.example.test'
	]);
	recordCases('proxy-hosts', [acceptance('hosts are deduplicated and sorted', input)]);
});

test('Rejects root, non-integer, or shared egress users', () => {
	const cases = [
		{ name: 'root proxy user is refused', override: { proxyUid: 0 } },
		{ name: 'negative browser user is refused', override: { browserUid: -1 } },
		{ name: 'fractional proxy user is refused', override: { proxyUid: 1.5 } },
		{ name: 'shared browser user is refused', override: { browserUid: 1100 } }
	].map(({ name, override }) => rejection(name, { ...base, ...override }, USERS));
	recordCases('bad-users', cases);
});

test('Accepts unprivileged ports and rejects privileged or fractional ports', () => {
	const cases = [
		{ name: 'port 1023 is privileged', proxyPort: 1023 },
		{ name: 'port 65536 is out of range', proxyPort: 65536 },
		{ name: 'fractional port is refused', proxyPort: 3128.5 }
	].map(({ name, proxyPort }) => rejection(name, { ...base, proxyPort }, PORT));
	const accepted = [
		{ name: 'port 1024 is the lowest unprivileged port', proxyPort: 1024 },
		{ name: 'port 65535 is the highest valid port', proxyPort: 65535 }
	].map(({ name, proxyPort }) => {
		const input = { ...base, proxyPort };
		expect(() => vaultEgressRules(input)).not.toThrow();
		return acceptance(name, input);
	});
	recordCases('bad-port', [...cases, ...accepted]);
});

test('Rejects non-IPv4 resolvers', () => {
	const cases = [
		{ name: 'hostname resolver is refused', resolver: 'dns.example.test' },
		{ name: 'IPv6 resolver is refused', resolver: '::1' },
		{ name: 'empty resolver is refused', resolver: '' }
	].map(({ name, resolver }) => rejection(name, { ...base, resolver }, RESOLVER));
	recordCases('bad-resolver', cases);
});

test('Requires at least one origin', () => {
	const input: VaultEgressInput = { ...base, origins: [] };
	const refused = rejection('empty origin list is refused', input, ORIGINS);
	recordCases('no-origins', [refused]);
});

test('Rejects origins and redirects that are not exact https origins', () => {
	const badValues = [
		'http://console.example.test',
		'https://console.example.test/',
		'https://console.example.test:8443',
		'https://console.example.test/path'
	];
	const originCases = badValues.map((value) =>
		rejection(
			`origin ${value} is refused`,
			{ ...base, origins: [value] },
			'Egress origins must be exact https origins: ' + value
		)
	);
	const redirectCases = badValues.map((value) =>
		rejection(
			`redirect ${value} is refused`,
			{ ...base, redirects: ['https://sso.example.test', value] },
			'Egress origins must be exact https origins: ' + value
		)
	);
	recordCases('inexact-origin', [...originCases, ...redirectCases]);
});
