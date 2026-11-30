import { test } from 'vitest';
import { WebPushHubError } from '../../src/services/projects-sessions/tracker-web-push-service/WebPushHubError';
import { recordExampleCases } from '../support/recordExampleCases';
import { expect } from '../verificationExpect';

const UNIT_ID = 'service.projects-sessions-tracker-web-push-service-web-push-hub-error';

function summarise(error: WebPushHubError): { name: string; status: number; message: string } {
	return { name: error.name, status: error.status, message: error.message };
}

test('Constructor formats the Hub status message, sets name to WebPushHubError, and exposes readonly status', () => {
	const err = new WebPushHubError(502);

	expect(err).toBeInstanceOf(Error);
	expect(err).toBeInstanceOf(WebPushHubError);
	expect(err.name).toBe('WebPushHubError');
	expect(err.status).toBe(502);
	expect(err.message).toBe('Hub answered 502');
	recordExampleCases(
		{
			unitId: UNIT_ID,
			symbol: 'WebPushHubError',
			state: 'formats-status-message-and-preserves-status',
			evidence: 'examples-cases',
			file: 'formats-status-message-and-preserves-status.json'
		},
		[
			{
				name: 'bad gateway status 502',
				input: 502,
				output: summarise(err)
			}
		]
	);
});

test('Each constructed instance carries only its own status code in status and message', () => {
	const forbidden = new WebPushHubError(403);
	const server = new WebPushHubError(500);

	expect(forbidden.status).toBe(403);
	expect(forbidden.message).toBe('Hub answered 403');
	expect(forbidden.name).toBe('WebPushHubError');
	expect(server.status).toBe(500);
	expect(server.message).toBe('Hub answered 500');
	expect(server.name).toBe('WebPushHubError');
	recordExampleCases(
		{
			unitId: UNIT_ID,
			symbol: 'WebPushHubError',
			state: 'preserves-distinct-numeric-statuses',
			evidence: 'examples-cases',
			file: 'preserves-distinct-numeric-statuses.json'
		},
		[
			{
				name: 'forbidden status 403',
				input: 403,
				output: summarise(forbidden)
			},
			{
				name: 'server error status 500',
				input: 500,
				output: summarise(server)
			}
		]
	);
});
