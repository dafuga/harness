import { Duplex } from 'node:stream';
import { test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { pipeHttpJson } from '../../src/adapters/execution-runtimes/container-cdp-adapter/pipeHttpJson';
import { ExpectedCliError } from '../../src/core/development-tooling/errors';

const unitId = 'adapter.execution-runtimes-container-cdp-adapter-pipe-http-json';
const errorMessage = 'The container browser did not answer.';

function makeStream() {
	const written: string[] = [];
	const stream = new Duplex({
		read() {},
		write(chunk: Buffer, _encoding, callback) {
			written.push(chunk.toString());
			callback();
		}
	});
	return { stream, written };
}

async function expectBrowserFailure(pending: Promise<unknown>, stream: Duplex): Promise<string> {
	let caught: unknown;
	try {
		await pending;
	} catch (error) {
		caught = error;
	}
	expect(caught).toBeInstanceOf(ExpectedCliError);
	const message = (caught as Error).message;
	expect(message).toBe(errorMessage);
	expect(stream.destroyed).toBe(true);
	return message;
}

function record(
	state: string,
	cases: Array<
		{ name: string; input: unknown } & (
			| { output: unknown; error?: never }
			| { error: unknown; output?: never }
		)
	>
) {
	recordExampleCases(
		{ unitId, symbol: 'pipeHttpJson', state, evidence: 'examples-cases', file: `${state}.json` },
		cases
	);
}

test('Sends the GET request and resolves the parsed JSON body, destroying the stream', async () => {
	const { stream, written } = makeStream();
	const pending = pipeHttpJson(stream, '/json/list');
	expect(written[0]).toBe('GET /json/list HTTP/1.1\r\nHost: 127.0.0.1:9222\r\n\r\n');
	stream.push(Buffer.from('HTTP/1.1 200 OK\r\nContent-Length: 11\r\n\r\n{"ok":true}'));
	const result = await pending;
	expect(result).toEqual({ ok: true });
	expect(stream.destroyed).toBe(true);
	record('writes-get-request-and-resolves-parsed-body', [
		{
			name: 'valid HTTP response resolves parsed JSON body',
			input: { path: '/json/list', response: '200 OK Content-Length: 11 {"ok":true}' },
			output: { written: written[0], parsed: result, destroyed: stream.destroyed }
		}
	]);
});

test('Accumulates chunks until the full content-length body arrived', async () => {
	const { stream } = makeStream();
	const pending = pipeHttpJson(stream, '/json/list');
	let settled = false;
	const tracked = pending.then((value) => {
		settled = true;
		return value;
	});
	stream.push(Buffer.from('HTTP/1.1 200 OK\r\nconTent-length: 7\r\n\r\n[1,'));
	await new Promise((resolve) => setTimeout(resolve, 0));
	expect(settled).toBe(false);
	stream.push(Buffer.from('2,3]'));
	const result = await tracked;
	expect(result).toEqual([1, 2, 3]);
	expect(stream.destroyed).toBe(true);
	record('waits-for-body-split-across-chunks', [
		{
			name: 'split chunks settle after full content-length body',
			input: { path: '/json/list', chunks: ['conTent-length: 7 [1,', '2,3]'] },
			output: result
		}
	]);
});

test('Rejects when headers carry no content-length', async () => {
	const { stream } = makeStream();
	const pending = pipeHttpJson(stream, '/json/list');
	stream.push(Buffer.from('HTTP/1.1 200 OK\r\nX: y\r\n\r\n[]'));
	const error = await expectBrowserFailure(pending, stream);
	record('rejects-without-content-length', [
		{
			name: 'response without content-length rejects',
			input: { path: '/json/list', headers: 'HTTP/1.1 200 OK\\r\\nX: y' },
			error
		}
	]);
});

test('Rejects when the body is not JSON', async () => {
	const { stream } = makeStream();
	const pending = pipeHttpJson(stream, '/json/list');
	stream.push(Buffer.from('HTTP/1.1 200 OK\r\nContent-Length: 3\r\n\r\nabc'));
	const error = await expectBrowserFailure(pending, stream);
	record('rejects-on-invalid-json-body', [
		{
			name: 'malformed JSON body rejects',
			input: { path: '/json/list', body: 'abc' },
			error
		}
	]);
});

test('Rejects when the stream errors, ends, or sends over 1 MiB without a header end', async () => {
	const errorCase = makeStream();
	const errorPending = pipeHttpJson(errorCase.stream, '/json/list');
	errorCase.stream.emit('error', new Error('x'));
	const onError = await expectBrowserFailure(errorPending, errorCase.stream);

	const endCase = makeStream();
	const endPending = pipeHttpJson(endCase.stream, '/json/list');
	endCase.stream.push(null);
	const onEnd = await expectBrowserFailure(endPending, endCase.stream);

	const oversizedCase = makeStream();
	const oversizedPending = pipeHttpJson(oversizedCase.stream, '/json/list');
	oversizedCase.stream.push(Buffer.alloc(1024 * 1024 + 1, 0x61));
	const onOversized = await expectBrowserFailure(oversizedPending, oversizedCase.stream);

	record('rejects-on-error-end-and-oversized-headers', [
		{ name: 'stream error rejects', input: { event: 'error' }, error: onError },
		{ name: 'early stream end rejects', input: { event: 'end' }, error: onEnd },
		{ name: 'oversized headers reject', input: { bytes: 1024 * 1024 + 1 }, error: onOversized }
	]);
});

test('Rejects when nothing arrives before the timeout', async () => {
	vi.useFakeTimers();
	try {
		const { stream } = makeStream();
		const pending = pipeHttpJson(stream, '/json/list', 50);
		const assertion = expect(pending).rejects.toThrow(errorMessage);
		await vi.advanceTimersByTimeAsync(50);
		await assertion;
		expect(stream.destroyed).toBe(true);
		record('rejects-after-timeout', [
			{
				name: 'silent stream rejects after timeout',
				input: { path: '/json/list', timeoutMs: 50 },
				error: errorMessage
			}
		]);
	} finally {
		vi.useRealTimers();
	}
});
