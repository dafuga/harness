import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	trackerFailureResponse,
	trackerResponse
} from '../../src/services/projects-sessions/tracker-local-api-service/trackerLocalResponse';

const unitId = 'service.projects-sessions-tracker-local-api-service-tracker-local-response';

test('Sends a text body with a trailing newline as plain text', async () => {
	const response = trackerResponse(200, 'hello');

	expect(response.status).toBe(200);
	expect(response.headers.get('content-type')).toBe('text/plain; charset=utf-8');
	const body = await response.text();
	expect(body).toBe('hello\n');
	recordExampleCases(
		{
			unitId,
			symbol: 'trackerResponse',
			state: 'text-body-gets-newline-and-plain-type',
			evidence: 'examples-cases',
			file: 'text-body-gets-newline-and-plain-type.json'
		},
		[
			{
				name: 'a string body gets a trailing newline and a plain text content type',
				input: { status: 200, body: 'hello' },
				output: {
					status: response.status,
					contentType: response.headers.get('content-type'),
					body
				}
			}
		]
	);
});

test('Sends an object body as indented JSON', async () => {
	const response = trackerResponse(201, { ok: true });

	expect(response.status).toBe(201);
	expect(response.headers.get('content-type')).toBe('application/json');
	const body = await response.text();
	expect(body).toBe('{\n  "ok": true\n}');
	recordExampleCases(
		{
			unitId,
			symbol: 'trackerResponse',
			state: 'object-body-is-pretty-json',
			evidence: 'examples-cases',
			file: 'object-body-is-pretty-json.json'
		},
		[
			{
				name: 'an object body is serialized as two-space indented JSON',
				input: { status: 201, body: { ok: true } },
				output: {
					status: response.status,
					contentType: response.headers.get('content-type'),
					body
				}
			}
		]
	);
});

test("trackerFailureResponse exposes a client error's message and body", async () => {
	const error = Object.assign(new Error('not found'), { status: 404, body: { id: 'abc' } });
	const response = trackerFailureResponse(error);

	expect(response.status).toBe(404);
	const body = await response.json();
	expect(body).toEqual({ error: 'not found', id: 'abc' });
	recordExampleCases(
		{
			unitId,
			symbol: 'trackerFailureResponse',
			state: 'client-error-exposes-message-and-body',
			evidence: 'examples-cases',
			file: 'client-error-exposes-message-and-body.json'
		},
		[
			{
				name: 'a 404 error exposes its message and the object body fields',
				input: { message: 'not found', status: 404, body: { id: 'abc' } },
				output: { status: response.status, body }
			}
		]
	);
});

test('trackerFailureResponse hides server errors and non-errors', async () => {
	const serverError = trackerFailureResponse(Object.assign(new Error('db down'), { status: 503 }));
	const thrown = trackerFailureResponse('boom');

	expect(serverError.status).toBe(500);
	expect(thrown.status).toBe(500);
	const serverBody = await serverError.json();
	const thrownBody = await thrown.json();
	expect(serverBody).toEqual({ error: 'internal server error' });
	expect(thrownBody).toEqual({ error: 'internal server error' });
	recordExampleCases(
		{
			unitId,
			symbol: 'trackerFailureResponse',
			state: 'other-failures-hide-message',
			evidence: 'examples-cases',
			file: 'other-failures-hide-message.json'
		},
		[
			{
				name: 'a 503 server error is answered with a generic 500 that hides its message',
				input: { message: 'db down', status: 503 },
				output: { status: serverError.status, body: serverBody }
			},
			{
				name: 'a thrown non-error value is answered with a generic 500',
				input: { thrown: 'boom' },
				output: { status: thrown.status, body: thrownBody }
			}
		]
	);
});
