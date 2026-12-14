import { test } from 'vitest';
import { ExpectedCliError } from '../../src/core/development-tooling/errors';
import { vaultEgressRules } from '../../src/utils/accounts-access/vaultEgressRules';
import { recordExampleCases } from '../support/recordExampleCases';
import { expect } from '../verificationExpect';

const unitId = 'function.accounts-access-vault-egress-rules';
const validInput = {
	origins: ['https://login.example.com', 'https://api.example.com'],
	redirects: ['https://login.example.com'],
	proxyUid: 1001,
	browserUid: 1002,
	proxyPort: 8443,
	resolver: '1.1.1.1'
};

function thrownBy(call: () => unknown): ExpectedCliError {
	try {
		call();
	} catch (error) {
		if (!(error instanceof ExpectedCliError)) throw error;
		return error;
	}
	throw new Error('Expected the egress rules input to be rejected.');
}

test('Renders drop-by-default rules and sorted proxy hosts', () => {
	const output = vaultEgressRules(validInput);
	expect(output.proxyHosts).toEqual(['api.example.com', 'login.example.com']);
	expect(output.nftables).toMatch(/^flush ruleset\n/);
	expect(output.nftables).toContain('policy drop;');
	expect(output.nftables).toContain('oif "lo" meta skuid 1002 tcp dport 8443 accept');
	expect(output.nftables).toContain('meta skuid 1001 ip daddr 1.1.1.1 udp dport 53 accept');
	expect(output.nftables).toContain('meta skuid 1001 tcp dport 443 accept');
	expect(output.nftables).toMatch(/}\n$/);
	recordExampleCases(
		{
			unitId,
			symbol: 'vaultEgressRules',
			state: 'renders-drop-by-default-rules-and-sorted-proxy-hosts',
			evidence: 'examples-cases',
			file: 'renders-drop-by-default-rules-and-sorted-proxy-hosts.json'
		},
		[{ name: 'renders allowed hosts and a drop-by-default ruleset', input: validInput, output }]
	);
});

test('Rejects shared users, privileged ports and IPv6 resolvers', () => {
	const cases = [
		{
			input: { ...validInput, browserUid: validInput.proxyUid },
			message: 'Egress rules need distinct nonroot proxy and browser users.'
		},
		{
			input: { ...validInput, proxyPort: 80 },
			message: 'The egress proxy port must be an unprivileged TCP port.'
		},
		{ input: { ...validInput, resolver: '::1' }, message: 'The resolver must be an IPv4 address.' }
	];
	const recorded = cases.map(({ input, message }) => {
		const error = thrownBy(() => vaultEgressRules(input));
		expect(error.message).toBe(message);
		return { name: message, input, output: { name: error.name, message: error.message } };
	});
	recordExampleCases(
		{
			unitId,
			symbol: 'vaultEgressRules',
			state: 'rejects-shared-users-privileged-ports-and-ipv6-resolvers',
			evidence: 'examples-cases',
			file: 'rejects-shared-users-privileged-ports-and-ipv6-resolvers.json'
		},
		recorded
	);
});

test('Rejects empty origins and non-exact HTTPS origins', () => {
	const cases = [
		{ input: { ...validInput, origins: [] }, message: 'Egress rules need at least one origin.' },
		{
			input: { ...validInput, origins: ['https://a.example.com/path'] },
			message: 'Egress origins must be exact https origins: https://a.example.com/path'
		}
	];
	const recorded = cases.map(({ input, message }) => {
		const error = thrownBy(() => vaultEgressRules(input));
		expect(error.message).toBe(message);
		return { name: message, input, output: { name: error.name, message: error.message } };
	});
	recordExampleCases(
		{
			unitId,
			symbol: 'vaultEgressRules',
			state: 'rejects-empty-origins-and-non-exact-https-origins',
			evidence: 'examples-cases',
			file: 'rejects-empty-origins-and-non-exact-https-origins.json'
		},
		recorded
	);
});
