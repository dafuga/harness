import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { TrackerHealthHttpError } from '../../src/services/projects-sessions/tracker-health-service/TrackerHealthHttpError';

const UNIT_ID = 'service.projects-sessions-tracker-health-service-tracker-health-http-error';

test('Extends Error and preserves the status code message', () => {
	const err = new TrackerHealthHttpError('503');
	expect(err instanceof Error).toBe(true);
	expect(err instanceof TrackerHealthHttpError).toBe(true);
	expect(err.message).toBe('503');
	expect(err.name).toBe('Error');
	recordExampleCases(
		{
			unitId: UNIT_ID,
			symbol: 'TrackerHealthHttpError',
			state: 'extends-error-and-preserves-status-message',
			evidence: 'examples-cases',
			file: 'extends-error-and-preserves-status-message.json'
		},
		[
			{
				name: 'status code error instance',
				input: { message: '503' },
				output: {
					isError: err instanceof Error,
					isTrackerHealthHttpError: err instanceof TrackerHealthHttpError,
					message: err.message,
					name: err.name
				}
			}
		]
	);
});

test('Supports default empty message and standard ErrorOptions cause', () => {
	const empty = new TrackerHealthHttpError();
	const cause = new Error('boom');
	const withCause = new TrackerHealthHttpError('502', { cause });
	expect(empty.message).toBe('');
	expect(withCause.message).toBe('502');
	expect(withCause.cause).toBe(cause);
	recordExampleCases(
		{
			unitId: UNIT_ID,
			symbol: 'TrackerHealthHttpError',
			state: 'allows-empty-message-and-cause-option',
			evidence: 'examples-cases',
			file: 'allows-empty-message-and-cause-option.json'
		},
		[
			{
				name: 'default empty message',
				input: {},
				output: { message: empty.message }
			},
			{
				name: 'message with ErrorOptions cause',
				input: { message: '502', cause: cause.message },
				output: {
					message: withCause.message,
					causeMessage: (withCause.cause as Error).message
				}
			}
		]
	);
});
