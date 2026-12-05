import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { vaultEgressRules } from '../../src/utils/accounts-access/vaultEgressRules';

const UNIT = 'function.accounts-access-vault-egress-rules';
const SYMBOL = 'vaultEgressRules';

function baseInput() {
	return {
		origins: ['https://console.example.test'],
		redirects: ['https://sso.example.test', 'https://console.example.test'],
		proxyUid: 1100,
		browserUid: 1200,
		proxyPort: 3128,
		resolver: '10.0.0.53'
	};
}

const EXPECTED_RULESET = [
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
].join('\n');

function expectCliError(input: unknown, message: string) {
	expect(() => vaultEgressRules(input as never)).toThrow(
		expect.objectContaining({ name: 'ExpectedCliError', message })
	);
}

function caseFor(name: string, input: unknown, error: string | null) {
	return error === null ? { name, input, output: null } : { name, input, error };
}

test('renders the exact drop-by-default ruleset', () => {
	const result = vaultEgressRules(baseInput());
	expect(result.nftables).toBe(EXPECTED_RULESET);
	recordExampleCases(
		{
			unitId: UNIT,
			symbol: SYMBOL,
			state: 'full-ruleset',
			evidence: 'examples-cases',
			file: 'full-ruleset.json'
		},
		[caseFor('base input renders the ruleset', baseInput(), null)]
	);
});

test('hosts are deduplicated across origins and redirects and sorted', () => {
	const input = {
		...baseInput(),
		origins: ['https://z.example.test', 'https://a.example.test'],
		redirects: ['https://m.example.test', 'https://a.example.test']
	};
	const result = vaultEgressRules(input);
	expect(result.proxyHosts).toEqual(['a.example.test', 'm.example.test', 'z.example.test']);
	recordExampleCases(
		{
			unitId: UNIT,
			symbol: SYMBOL,
			state: 'proxy-hosts',
			evidence: 'examples-cases',
			file: 'proxy-hosts.json'
		},
		[{ name: 'hosts deduplicated and sorted', input, output: result.proxyHosts }]
	);
});

test('root, non-integer or shared users are rejected', () => {
	const message = 'Egress rules need distinct nonroot proxy and browser users.';
	const overrides = [{ proxyUid: 0 }, { browserUid: -1 }, { proxyUid: 1.5 }, { browserUid: 1100 }];
	for (const override of overrides) {
		expectCliError({ ...baseInput(), ...override }, message);
	}
	recordExampleCases(
		{
			unitId: UNIT,
			symbol: SYMBOL,
			state: 'bad-users',
			evidence: 'examples-cases',
			file: 'bad-users.json'
		},
		overrides.map((override, index) =>
			caseFor(`bad user case ${index + 1}`, { ...baseInput(), ...override }, message)
		)
	);
});

test('the proxy port must be unprivileged', () => {
	const message = 'The egress proxy port must be an unprivileged TCP port.';
	const rejected = [1023, 65_536, 3128.5];
	for (const proxyPort of rejected) {
		expectCliError({ ...baseInput(), proxyPort }, message);
	}
	expect(() => vaultEgressRules({ ...baseInput(), proxyPort: 1024 })).not.toThrow();
	expect(() => vaultEgressRules({ ...baseInput(), proxyPort: 65_535 })).not.toThrow();
	recordExampleCases(
		{
			unitId: UNIT,
			symbol: SYMBOL,
			state: 'bad-port',
			evidence: 'examples-cases',
			file: 'bad-port.json'
		},
		[
			...rejected.map((proxyPort) =>
				caseFor(`proxy port ${proxyPort} rejected`, { ...baseInput(), proxyPort }, message)
			),
			{
				name: 'proxy port 1024 accepted',
				input: { ...baseInput(), proxyPort: 1024 },
				output: null
			},
			{
				name: 'proxy port 65535 accepted',
				input: { ...baseInput(), proxyPort: 65_535 },
				output: null
			}
		]
	);
});

test('the resolver must be IPv4', () => {
	const message = 'The resolver must be an IPv4 address.';
	const resolvers = ['dns.example.test', '::1', ''];
	for (const resolver of resolvers) {
		expectCliError({ ...baseInput(), resolver }, message);
	}
	recordExampleCases(
		{
			unitId: UNIT,
			symbol: SYMBOL,
			state: 'bad-resolver',
			evidence: 'examples-cases',
			file: 'bad-resolver.json'
		},
		resolvers.map((resolver) =>
			caseFor(
				`resolver ${JSON.stringify(resolver)} rejected`,
				{ ...baseInput(), resolver },
				message
			)
		)
	);
});

test('at least one origin is required', () => {
	const input = { ...baseInput(), origins: [] };
	const message = 'Egress rules need at least one origin.';
	expectCliError(input, message);
	recordExampleCases(
		{
			unitId: UNIT,
			symbol: SYMBOL,
			state: 'no-origins',
			evidence: 'examples-cases',
			file: 'no-origins.json'
		},
		[caseFor('empty origins rejected', input, message)]
	);
});

test('origins and redirects must be exact https origins', () => {
	const bad = [
		'http://console.example.test',
		'https://console.example.test/',
		'https://console.example.test:8443',
		'https://console.example.test/path'
	];
	for (const value of bad) {
		expectCliError(
			{ ...baseInput(), origins: [value] },
			'Egress origins must be exact https origins: ' + value
		);
		expectCliError(
			{ ...baseInput(), redirects: [value] },
			'Egress origins must be exact https origins: ' + value
		);
	}
	recordExampleCases(
		{
			unitId: UNIT,
			symbol: SYMBOL,
			state: 'inexact-origin',
			evidence: 'examples-cases',
			file: 'inexact-origin.json'
		},
		bad.map((value) =>
			caseFor(
				`origin ${value} rejected`,
				{ ...baseInput(), origins: [value] },
				'Egress origins must be exact https origins: ' + value
			)
		)
	);
});
