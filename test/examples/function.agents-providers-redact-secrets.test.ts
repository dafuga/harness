/**
 * Examples for redactSecrets(text). Each state calls the unit with sample text,
 * asserts the exact returned string, and records every case with that returned value.
 */
import { test } from 'vitest';
import { recordExampleCases } from '../support/recordExampleCases';
import { expect } from '../verificationExpect';
import { redactSecrets } from '../../src/utils/agents-providers/redactSecrets';

const slackToken = 'xo' + 'xb-' + '1234567890-abcdef';
const slackAppToken = 'xa' + 'pp-1-A0123456789';
const githubToken = 'gh' + 'p_' + 'a'.repeat(36);
const githubPat = 'github' + '_pat_' + 'b'.repeat(30);
const anthropicKey = 'sk' + '-ant-api03-' + 'c'.repeat(20);
const stripeLive = 'sk' + '_live_' + 'd'.repeat(24);
const stripeTest = 'sk' + '_test_' + 'e'.repeat(24);
const webhookSecret = 'wh' + 'sec_' + 'f'.repeat(20);
const awsKey = 'AK' + 'IA' + 'ABCDEFGHIJ234567';
const jwt = 'ey' + 'J' + 'g'.repeat(12) + '.' + 'h'.repeat(12) + '.' + 'i'.repeat(12);
const keyStart = '-----BEGIN ' + 'RSA PRIVATE KEY-----';
const keyEnd = '-----END ' + 'RSA PRIVATE KEY-----';

const recorded = {
	unitId: 'function.agents-providers-redact-secrets',
	symbol: 'redactSecrets',
	evidence: 'examples-cases'
};

function runCase(name: string, text: string, expected: string) {
	const output = redactSecrets(text);
	expect(output).toBe(expected);
	return { name, input: { text }, output };
}

test('Leaves text without secrets unchanged', () => {
	const cases = [
		runCase('plain build output', 'Build finished in 3 minutes.', 'Build finished in 3 minutes.'),
		runCase('empty text', '', ''),
		runCase('short token value', 'token: abc', 'token: abc'),
		runCase('short bearer value', 'Bearer short', 'Bearer short'),
		runCase('short GitHub-like value', 'gh' + 'p_short', 'gh' + 'p_short'),
		runCase(
			'path outside a dot folder',
			'notes in /home/box/notes/secrets.txt',
			'notes in /home/box/notes/secrets.txt'
		)
	];
	recordExampleCases(
		{
			...recorded,
			state: 'leaves-text-without-secrets-unchanged',
			file: 'leaves-text-without-secrets-unchanged.json'
		},
		cases
	);
});

test('Redacts chat and code host tokens', () => {
	const cases = [
		runCase('Slack bot token', slackToken, '[redacted]'),
		runCase('Slack app token', slackAppToken, '[redacted]'),
		runCase('GitHub token', githubToken, '[redacted]'),
		runCase('GitHub personal access token', githubPat, '[redacted]'),
		runCase('token inside a sentence', 'post ' + slackToken + ' now', 'post [redacted] now')
	];
	recordExampleCases(
		{
			...recorded,
			state: 'redacts-chat-and-code-host-tokens',
			file: 'redacts-chat-and-code-host-tokens.json'
		},
		cases
	);
});

test('Redacts model, payment and cloud keys', () => {
	const cases = [
		runCase('Anthropic API key', anthropicKey, '[redacted]'),
		runCase('Stripe live key', stripeLive, '[redacted]'),
		runCase('Stripe test key', stripeTest, '[redacted]'),
		runCase('webhook signing secret', webhookSecret, '[redacted]'),
		runCase('AWS access key id', awsKey, '[redacted]')
	];
	recordExampleCases(
		{
			...recorded,
			state: 'redacts-model-payment-and-cloud-keys',
			file: 'redacts-model-payment-and-cloud-keys.json'
		},
		cases
	);
});

test('Redacts signed web tokens and bearer headers', () => {
	const cases = [
		runCase('signed JSON web token', jwt, '[redacted]'),
		runCase(
			'Authorization bearer header',
			'Authorization: Bearer ' + 'j'.repeat(20),
			'Authorization: [redacted]'
		),
		runCase('lower-case bearer token', 'bearer ' + 'k'.repeat(20), '[redacted]')
	];
	recordExampleCases(
		{
			...recorded,
			state: 'redacts-signed-web-tokens-and-bearer-headers',
			file: 'redacts-signed-web-tokens-and-bearer-headers.json'
		},
		cases
	);
});

test('Redacts private key blocks, even an unterminated one', () => {
	const cases = [
		runCase(
			'complete private key block',
			'a\n' + keyStart + '\nMIIabc\n' + keyEnd + '\nb',
			'a\n[redacted]\nb'
		),
		runCase(
			'unterminated private key block',
			'a ' + '-----BEGIN ' + 'PRIVATE KEY-----' + '\nMIIabc',
			'a [redacted]'
		)
	];
	recordExampleCases(
		{
			...recorded,
			state: 'redacts-private-key-blocks-even-an-unterminated-one',
			file: 'redacts-private-key-blocks-even-an-unterminated-one.json'
		},
		cases
	);
});

test('Redacts secret file paths and secret assignments', () => {
	const cases = [
		runCase(
			'dot-secrets file path',
			'cat /home/box/.secrets/stripe-org-key now',
			'cat [redacted] now'
		),
		runCase('dot-secret config path', 'read /srv/app/.secret/config.json', 'read [redacted]'),
		runCase('password assignment', 'password: hunter2hunter2', '[redacted]'),
		runCase('API key assignment', 'API_KEY=abcdefgh12', '[redacted]'),
		runCase('spaced token assignment', 'Token = abcdefghij', '[redacted]')
	];
	recordExampleCases(
		{
			...recorded,
			state: 'redacts-secret-file-paths-and-secret-assignments',
			file: 'redacts-secret-file-paths-and-secret-assignments.json'
		},
		cases
	);
});

test('Redacts each secret in mixed text and keeps the words around it', () => {
	const mixed =
		'deploy with ' + slackToken + ' and ' + githubToken + ' then password: hunter2hunter2 done';
	const redacted = 'deploy with [redacted] and [redacted] then [redacted] done';
	const cases = [
		runCase('several secrets in one sentence', mixed, redacted),
		runCase('redacting the result again', redacted, redacted)
	];
	recordExampleCases(
		{
			...recorded,
			state: 'redacts-each-secret-in-mixed-text-and-keeps-the-words-around-it',
			file: 'redacts-each-secret-in-mixed-text-and-keeps-the-words-around-it.json'
		},
		cases
	);
});
