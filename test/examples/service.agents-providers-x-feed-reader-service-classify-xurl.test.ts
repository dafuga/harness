import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { classifyXUrl } from '../../src/services/agents-providers/x-feed-reader-service/classifyXUrl';
import type { XUrlState } from '../../src/services/agents-providers/x-feed-reader-service/classifyXUrl.types';

const unitId = 'service.agents-providers-x-feed-reader-service-classify-xurl';
const symbol = 'classifyXUrl';

function classifyAll(
	addresses: string[]
): Array<{ name: string; input: string; output: XUrlState }> {
	return addresses.map((address) => ({
		name: address || 'empty address',
		input: address,
		output: classifyXUrl(address)
	}));
}

function record(state: string, cases: ReturnType<typeof classifyAll>): void {
	recordExampleCases(
		{ unitId, symbol, state, evidence: 'examples-cases', file: `${state}.json` },
		cases
	);
}

test('home and mentions are feeds on every accepted host', () => {
	const addresses = [
		'https://x.com/home',
		'https://www.x.com/home/',
		'https://twitter.com/notifications/mentions',
		'https://www.twitter.com/home?x=1'
	];
	for (const address of addresses) expect(classifyXUrl(address)).toBe('feed');
	record('feed-pages', classifyAll(addresses));
});

test('account verification paths are a site check', () => {
	const addresses = [
		'https://x.com/account/access',
		'https://x.com/account/login_challenge?a=1',
		'https://x.com/account/login_verification/step'
	];
	for (const address of addresses) expect(classifyXUrl(address)).toBe('site-check');
	record('site-check', classifyAll(addresses));
});

test('any other path on X counts as signed out', () => {
	const addresses = [
		'https://x.com',
		'https://x.com/i/flow/login',
		'https://x.com/notifications',
		'https://x.com/Home',
		'https://x.com/account/settings'
	];
	for (const address of addresses) expect(classifyXUrl(address)).toBe('signed-out');
	record('unknown-is-signed-out', classifyAll(addresses));
});

test('other hosts, non-https and unparsable addresses are elsewhere', () => {
	const addresses = [
		'http://x.com/home',
		'https://mobile.x.com/home',
		'https://x.com.example.invalid/home',
		'about:blank',
		'not a url',
		''
	];
	for (const address of addresses) expect(classifyXUrl(address)).toBe('elsewhere');
	record('elsewhere', classifyAll(addresses));
});
