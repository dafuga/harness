import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { sanitizeTrackerText } from '../../src/utils/projects-sessions/sanitizeTrackerText';

test('Redacts tokens and assigned secrets', () => {
	const tokenInput = 'use ghp_' + 'A'.repeat(24) + ' now';
	const tokenOutput = sanitizeTrackerText(tokenInput);
	const secretInput = 'token=abc123 ok';
	const secretOutput = sanitizeTrackerText(secretInput);
	expect(tokenOutput).toBe('use [redacted] now');
	expect(secretOutput).toBe('[redacted] ok');
	recordExampleCases(
		{
			unitId: 'function.projects-sessions-sanitize-tracker-text',
			symbol: 'sanitizeTrackerText',
			state: 'redacts-tokens-and-assigned-secrets',
			evidence: 'examples-cases',
			file: 'redacts-tokens-and-assigned-secrets.json'
		},
		[
			{ name: 'GitHub token', input: { text: tokenInput }, output: tokenOutput },
			{ name: 'assigned token', input: { text: secretInput }, output: secretOutput }
		]
	);
});

test('Redacts an authorization header to end of line', () => {
	const input = 'Authorization: Bearer abcdefghijklmnop\nnext';
	const output = sanitizeTrackerText(input);
	expect(output).toBe('[redacted]\nnext');
	recordExampleCases(
		{
			unitId: 'function.projects-sessions-sanitize-tracker-text',
			symbol: 'sanitizeTrackerText',
			state: 'redacts-authorization-header-to-end-of-line',
			evidence: 'examples-cases',
			file: 'redacts-authorization-header-to-end-of-line.json'
		},
		[{ name: 'authorization header before another line', input: { text: input }, output }]
	);
});

test('Redacts local callbacks and runtime paths', () => {
	const pathInput = 'see /Users/dan/x.log now';
	const pathOutput = sanitizeTrackerText(pathInput);
	const callbackInput = 'open http://localhost:3000/callback done';
	const callbackOutput = sanitizeTrackerText(callbackInput);
	expect(pathOutput).toBe('see [redacted] now');
	expect(callbackOutput).toBe('open [redacted] done');
	recordExampleCases(
		{
			unitId: 'function.projects-sessions-sanitize-tracker-text',
			symbol: 'sanitizeTrackerText',
			state: 'redacts-local-callbacks-and-runtime-paths',
			evidence: 'examples-cases',
			file: 'redacts-local-callbacks-and-runtime-paths.json'
		},
		[
			{ name: 'absolute runtime path', input: { text: pathInput }, output: pathOutput },
			{ name: 'local callback URL', input: { text: callbackInput }, output: callbackOutput }
		]
	);
});

test('Leaves ordinary words and public urls', () => {
	const input =
		'The secretary got the API key from vendor at https://example.com/docs and src/app.ts';
	const output = sanitizeTrackerText(input);
	expect(output).toBe(input);
	recordExampleCases(
		{
			unitId: 'function.projects-sessions-sanitize-tracker-text',
			symbol: 'sanitizeTrackerText',
			state: 'leaves-ordinary-words-and-public-urls',
			evidence: 'examples-cases',
			file: 'leaves-ordinary-words-and-public-urls.json'
		},
		[{ name: 'ordinary words, public URL and relative path', input: { text: input }, output }]
	);
});
