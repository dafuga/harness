import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	trackerFailureResponse,
	trackerResponse
} from '../../src/services/projects-sessions/tracker-local-api-service/trackerLocalResponse';

const unitId = 'service.projects-sessions-tracker-local-api-service-tracker-local-response';
const symbol = 'trackerFailureResponse';

function record(state: string, cases: Parameters<typeof recordExampleCases>[1]) {
	return recordExampleCases(
		{ unitId, symbol, state, evidence: 'examples-cases', file: `${state}.json` },
		cases
	);
}

function withStatus(message: string, status: unknown, body?: unknown): Error {
	return Object.assign(new Error(message), body === undefined ? { status } : { status, body });
}

test('A 4xx error exposes its message', async () => {
	const error = withStatus('bad input', 400);
	const response = trackerFailureResponse(error);
	expect(response.status).toBe(400);
	expect(response.headers.get('content-type')).toBe('application/json');
	expect(await response.json()).toEqual({ error: 'bad input' });
	record('client-error', [
		{
			name: 'a 400 error keeps its message',
			input: { message: 'bad input', status: 400 },
			output: { status: 400, json: { error: 'bad input' } }
		}
	]);
});

test('An object body is merged into the reply', async () => {
	const duplicate = trackerFailureResponse(withStatus('dup', 409, { duplicate: 'abc' }));
	expect(duplicate.status).toBe(409);
	expect(await duplicate.json()).toEqual({ error: 'dup', duplicate: 'abc' });
	const textBody = trackerFailureResponse(withStatus('dup', 409, 'text'));
	expect(await textBody.json()).toEqual({ error: 'dup' });
	record('client-error-body', [
		{
			name: 'object body is merged',
			input: { status: 409, body: { duplicate: 'abc' } },
			output: { status: 409, json: { error: 'dup', duplicate: 'abc' } }
		},
		{
			name: 'string body is ignored',
			input: { status: 409, body: 'text' },
			output: { status: 409, json: { error: 'dup' } }
		}
	]);
});

test('Other failures become a bare 500', async () => {
	const cases = [
		{ name: 'a 500 error is hidden', error: withStatus('secret', 500) },
		{ name: 'a status below 400 is hidden', error: withStatus('secret', 399) },
		{ name: 'a plain error is hidden', error: new Error('secret') },
		{ name: 'a plain object is hidden', error: { status: 404, message: 'x' } },
		{ name: 'a string status is hidden', error: withStatus('secret', '404') }
	];
	for (const { error } of cases) {
		const response = trackerFailureResponse(error);
		expect(response.status).toBe(500);
		expect(await response.json()).toEqual({ error: 'internal server error' });
	}
	record(
		'hidden-errors',
		cases.map(({ name, error }) => ({
			name,
			input: error,
			output: { status: 500, json: { error: 'internal server error' } }
		}))
	);
});

test('trackerResponse sends strings as plain text with a newline', async () => {
	const response = trackerResponse(201, 'hello');
	expect(response.status).toBe(201);
	expect(response.headers.get('content-type')).toBe('text/plain; charset=utf-8');
	expect(await response.text()).toBe('hello\n');
	record('text-response', [
		{
			name: 'string body is sent as text',
			input: { status: 201, body: 'hello' },
			output: { status: 201, text: 'hello\n' }
		}
	]);
});

test('trackerResponse pretty-prints other values', async () => {
	const response = trackerResponse(200, { a: 1 });
	expect(response.headers.get('content-type')).toBe('application/json');
	expect(await response.text()).toBe('{\n  "a": 1\n}');
	record('json-response', [
		{
			name: 'object body is pretty-printed',
			input: { status: 200, body: { a: 1 } },
			output: { text: '{\n  "a": 1\n}' }
		}
	]);
});
