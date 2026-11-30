import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { classifyXUrl } from '../../src/services/agents-providers/x-feed-reader-service/classifyXUrl';
import type { XUrlState } from '../../src/services/agents-providers/x-feed-reader-service/classifyXUrl.types';

const unitId = 'service.agents-providers-x-feed-reader-service-classify-xurl';
const symbol = 'classifyXUrl';

function classifyAll(addresses: string[]): XUrlState[] {
	return addresses.map((address) => classifyXUrl(address));
}

function toCases(addresses: string[], outputs: XUrlState[]) {
	return addresses.map((address, index) => ({
		name: JSON.stringify(address),
		input: { address },
		output: outputs[index]
	}));
}

test('Home and mentions are feeds on every accepted host', () => {
	const addresses = [
		'https://x.com/home',
		'https://www.x.com/home/',
		'https://twitter.com/notifications/mentions',
		'https://www.twitter.com/home?x=1'
	];
	const outputs = classifyAll(addresses);
	expect(outputs).toEqual(['feed', 'feed', 'feed', 'feed']);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'feed-pages',
			evidence: 'examples-cases',
			file: 'feed-pages.json'
		},
		toCases(addresses, outputs)
	);
});

test('Account verification paths are a site check', () => {
	const addresses = [
		'https://x.com/account/access',
		'https://x.com/account/login_challenge?a=1',
		'https://x.com/account/login_verification/step'
	];
	const outputs = classifyAll(addresses);
	expect(outputs).toEqual(['site-check', 'site-check', 'site-check']);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'site-check',
			evidence: 'examples-cases',
			file: 'site-check.json'
		},
		toCases(addresses, outputs)
	);
});

test('Any other path on X counts as signed out', () => {
	const addresses = [
		'https://x.com',
		'https://x.com/i/flow/login',
		'https://x.com/notifications',
		'https://x.com/Home',
		'https://x.com/account/settings'
	];
	const outputs = classifyAll(addresses);
	expect(outputs).toEqual(['signed-out', 'signed-out', 'signed-out', 'signed-out', 'signed-out']);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'unknown-is-signed-out',
			evidence: 'examples-cases',
			file: 'unknown-is-signed-out.json'
		},
		toCases(addresses, outputs)
	);
});

test('Other hosts, non-https and unparsable addresses are elsewhere', () => {
	const addresses = [
		'http://x.com/home',
		'https://mobile.x.com/home',
		'https://x.com.example.invalid/home',
		'about:blank',
		'not a url',
		''
	];
	const outputs = classifyAll(addresses);
	expect(outputs).toEqual([
		'elsewhere',
		'elsewhere',
		'elsewhere',
		'elsewhere',
		'elsewhere',
		'elsewhere'
	]);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'elsewhere',
			evidence: 'examples-cases',
			file: 'elsewhere.json'
		},
		toCases(addresses, outputs)
	);
});
