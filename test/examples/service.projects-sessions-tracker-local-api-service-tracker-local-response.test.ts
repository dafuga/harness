import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	trackerFailureResponse,
	trackerResponse
} from '../../src/services/projects-sessions/tracker-local-api-service/trackerLocalResponse';

const unitId = 'service.projects-sessions-tracker-local-api-service-tracker-local-response';
const symbol = 'trackerFailureResponse';

type Observed = { status: number; contentType: string | null; text: string };

/** Reads a response into plain data so the recorded trace stays JSON-serializable. */
async function observe(response: Response): Promise<Observed> {
	const text = await response.text();
	return { status: response.status, contentType: response.headers.get('content-type'), text };
}

/** Builds the thrown value under test; the fields are recorded beside the message. */
function makeError(message: string, fields: Record<string, unknown> = {}) {
	return Object.assign(new Error(message), fields);
}

test('A 4xx error exposes its message', async () => {
	const error = makeError('bad input', { status: 400 });
	const observed = await observe(trackerFailureResponse(error));
	expect(observed.status).toBe(400);
	expect(observed.contentType).toBe('application/json');
	expect(JSON.parse(observed.text)).toEqual({ error: 'bad input' });
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'client-error',
			evidence: 'examples-cases',
			file: 'client-error.json'
		},
		[
			{
				name: 'Error with status 400 exposes its message',
				input: { message: 'bad input', fields: { status: 400 } },
				output: observed
			}
		]
	);
});

test('An object body is merged into the reply', async () => {
	const withBody = makeError('dup', { status: 409, body: { duplicate: 'abc' } });
	const withText = makeError('dup', { status: 409, body: 'text' });
	const merged = await observe(trackerFailureResponse(withBody));
	const plain = await observe(trackerFailureResponse(withText));
	expect(merged.status).toBe(409);
	expect(JSON.parse(merged.text)).toEqual({ error: 'dup', duplicate: 'abc' });
	expect(plain.status).toBe(409);
	expect(JSON.parse(plain.text)).toEqual({ error: 'dup' });
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'client-error-body',
			evidence: 'examples-cases',
			file: 'client-error-body.json'
		},
		[
			{
				name: 'object body is merged into the reply',
				input: { message: 'dup', fields: { status: 409, body: { duplicate: 'abc' } } },
				output: merged
			},
			{
				name: 'string body is ignored',
				input: { message: 'dup', fields: { status: 409, body: 'text' } },
				output: plain
			}
		]
	);
});

test('Other failures become a bare 500', async () => {
	const cases = [
		{
			name: 'Error with status 500',
			input: { message: 'secret', fields: { status: 500 } },
			error: makeError('secret', { status: 500 })
		},
		{
			name: 'Error with status 399',
			input: { message: 'secret', fields: { status: 399 } },
			error: makeError('secret', { status: 399 })
		},
		{
			name: 'Error without status',
			input: { message: 'secret' },
			error: new Error('secret')
		},
		{
			name: 'plain object with status 404',
			input: { plainObject: { status: 404, message: 'x' } },
			error: { status: 404, message: 'x' }
		},
		{
			name: 'Error with string status 404',
			input: { message: 'secret', fields: { status: '404' } },
			error: makeError('secret', { status: '404' })
		}
	];
	const recorded: Array<{ name: string; input: unknown; output: Observed }> = [];
	for (const { name, input, error } of cases) {
		const observed = await observe(trackerFailureResponse(error));
		expect(observed.status).toBe(500);
		expect(JSON.parse(observed.text)).toEqual({ error: 'internal server error' });
		recorded.push({ name, input, output: observed });
	}
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'hidden-errors',
			evidence: 'examples-cases',
			file: 'hidden-errors.json'
		},
		recorded
	);
});

test('trackerResponse sends strings as plain text with a newline', async () => {
	const observed = await observe(trackerResponse(201, 'hello'));
	expect(observed).toEqual({
		status: 201,
		contentType: 'text/plain; charset=utf-8',
		text: 'hello\n'
	});
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'text-response',
			evidence: 'examples-cases',
			file: 'text-response.json'
		},
		[
			{
				name: 'string body is sent as text with a newline',
				input: { status: 201, body: 'hello' },
				output: observed
			}
		]
	);
});

test('trackerResponse pretty-prints other values', async () => {
	const observed = await observe(trackerResponse(200, { a: 1 }));
	expect(observed.contentType).toBe('application/json');
	expect(observed.text).toBe('{\n  "a": 1\n}');
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'json-response',
			evidence: 'examples-cases',
			file: 'json-response.json'
		},
		[
			{
				name: 'object body is pretty-printed JSON',
				input: { status: 200, body: { a: 1 } },
				output: observed
			}
		]
	);
});
