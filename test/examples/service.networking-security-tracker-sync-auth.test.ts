import { test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { TrackerSyncAuthService } from '../../src/services/networking-security/TrackerSyncAuthService';

const unitId = 'service.networking-security-tracker-sync-auth';
const example = { unitId, symbol: 'TrackerSyncAuthService', evidence: 'examples-cases' as const };
const secret = 'synthetic tracker signing key';
const timestamp = 1_700_000_000_000;
const pull = { method: 'GET', pathAndQuery: '/sync/pull?since=42&wait=0&limit=500&fixture=%2f' };
const health = { method: 'GET', pathAndQuery: '/sync/health' };
const record = (
	state: string,
	file: string,
	item: { name: string; input: unknown; output: unknown }
) => recordExampleCases({ ...example, state, file }, [item]);

test('Signs a request into the legacy TrackerHMAC header', () => {
	const output = new TrackerSyncAuthService(secret).authorizationHeader(pull, timestamp);
	expect(output).toBe(
		'TrackerHMAC ts=1700000000000,sig=59f1b37ded5fbdf1336c06ce86829bb53aba11001e7f7dcc8e5545e025651a35'
	);
	record(
		'authorization-header-matches-pinned-legacy-signature',
		'authorization-header-matches-pinned-legacy-signature.json',
		{ name: 'legacy pull', input: { secret, request: pull, timestamp }, output }
	);
});

test('The body changes the signature, and no body means an empty body', () => {
	const auth = new TrackerSyncAuthService(secret);
	const bodyRequest = {
		method: 'POST',
		pathAndQuery: '/sync/push',
		body: '{"node":"fixture-spoke","ops":[{"seq":1,"op_id":"fixture:1","fields":{"title":"café ☕"}}]}'
	};
	const bodyOutput = auth.authorizationHeader(bodyRequest, timestamp);
	const missingOutput = auth.authorizationHeader(health, timestamp);
	const emptyOutput = auth.authorizationHeader({ ...health, body: '' }, timestamp);
	expect(bodyOutput).toBe(
		'TrackerHMAC ts=1700000000000,sig=86daaae63a2b0517d3d028c9b19917c0111f3179bb7cba7322a26ef80e9ffcb0'
	);
	expect(missingOutput).toBe(
		'TrackerHMAC ts=1700000000000,sig=fa4549500147d838c4bbdc3e36d5689d79c6f4701d66d9a3d0f80e5373505afc'
	);
	expect(missingOutput).toBe(emptyOutput);
	record(
		'body-is-part-of-the-signature-and-missing-body-equals-empty',
		'body-is-part-of-the-signature-and-missing-body-equals-empty.json',
		{
			name: 'body and bodyless requests',
			input: {
				secret,
				timestamp,
				bodyRequest,
				missingBody: health,
				emptyBody: { ...health, body: '' }
			},
			output: { bodyOutput, missingOutput, emptyOutput }
		}
	);
});

test('Without a now argument the header carries the current clock time', () => {
	vi.useFakeTimers();
	vi.setSystemTime(timestamp);
	try {
		const auth = new TrackerSyncAuthService(secret);
		const output = auth.authorizationHeader(health);
		const explicitOutput = auth.authorizationHeader(health, timestamp);
		expect(output).toBe(explicitOutput);
		expect(output.startsWith('TrackerHMAC ts=1700000000000,sig=')).toBe(true);
		record('header-uses-current-time-by-default', 'header-uses-current-time-by-default.json', {
			name: 'fake clock',
			input: { secret, request: health, clock: timestamp },
			output
		});
	} finally {
		vi.useRealTimers();
	}
});

test('Accepts a valid header at the exact timestamp and at plus or minus five minutes', () => {
	const header = new TrackerSyncAuthService(secret).authorizationHeader(pull, timestamp);
	const output = [timestamp, timestamp - 300_000, timestamp + 300_000].map((now) =>
		new TrackerSyncAuthService(secret).verify(pull, header, now)
	);
	const byteSecretOutput = new TrackerSyncAuthService(new TextEncoder().encode(secret)).verify(
		pull,
		header,
		timestamp
	);
	expect(output).toEqual([true, true, true]);
	expect(byteSecretOutput).toBe(true);
	record(
		'verify-accepts-a-fresh-header-through-the-inclusive-window',
		'verify-accepts-a-fresh-header-through-the-inclusive-window.json',
		{ name: 'string secret window', input: { secret, request: pull, timestamp, header }, output }
	);
	record(
		'verify-accepts-a-fresh-header-through-the-inclusive-window',
		'verify-accepts-a-fresh-header-through-the-inclusive-window.json',
		{
			name: 'byte secret',
			input: {
				secretBytes: Array.from(new TextEncoder().encode(secret)),
				request: pull,
				timestamp,
				header
			},
			output: byteSecretOutput
		}
	);
});

test('Rejects a header more than five minutes from now', () => {
	const header = new TrackerSyncAuthService(secret).authorizationHeader(pull, timestamp);
	const output = [timestamp - 300_001, timestamp + 300_001].map((now) =>
		new TrackerSyncAuthService(secret).verify(pull, header, now)
	);
	expect(output).toEqual([false, false]);
	record(
		'verify-rejects-timestamps-outside-the-window',
		'verify-rejects-timestamps-outside-the-window.json',
		{
			name: 'outside window',
			input: {
				secret,
				request: pull,
				timestamp,
				header,
				now: [timestamp - 300_001, timestamp + 300_001]
			},
			output
		}
	);
});

test('Rejects a different method, path, body or secret', () => {
	const auth = new TrackerSyncAuthService(secret);
	const request = { method: 'POST', pathAndQuery: '/sync/push', body: '{"a":1}' };
	const header = auth.authorizationHeader(request, timestamp);
	const output = [
		auth.verify(request, header, timestamp),
		auth.verify({ ...request, method: 'GET' }, header, timestamp),
		auth.verify({ ...request, pathAndQuery: '/sync/push?x=1' }, header, timestamp),
		auth.verify({ ...request, body: '{"a":2}' }, header, timestamp),
		new TrackerSyncAuthService('other fixture key').verify(request, header, timestamp)
	];
	expect(output).toEqual([true, false, false, false, false]);
	record(
		'verify-rejects-changed-request-or-other-key',
		'verify-rejects-changed-request-or-other-key.json',
		{
			name: 'changed request or key',
			input: { secret, request, header, otherSecret: 'other fixture key', timestamp },
			output
		}
	);
});

test('Rejects absent, wrongly formatted or non-hex headers without throwing', () => {
	const auth = new TrackerSyncAuthService(secret);
	const header = auth.authorizationHeader(health, timestamp);
	const malformed: Array<string | undefined> = [
		undefined,
		'',
		header.replace('TrackerHMAC', 'Bearer'),
		header.slice(0, -1),
		header.toUpperCase(),
		`${header} `
	];
	const output = malformed.map((authorization) => auth.verify(health, authorization, timestamp));
	expect(output).toEqual([false, false, false, false, false, false]);
	record(
		'verify-rejects-missing-or-malformed-headers',
		'verify-rejects-missing-or-malformed-headers.json',
		{
			name: 'missing and malformed',
			input: { secret, request: health, timestamp, headers: ['<missing>', ...malformed.slice(1)] },
			output
		}
	);
});
