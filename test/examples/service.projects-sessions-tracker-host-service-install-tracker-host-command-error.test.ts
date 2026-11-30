import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { TrackerHostCommandError } from '../../src/services/projects-sessions/tracker-host-service-install/TrackerHostCommandError';

const UNIT_ID = 'service.projects-sessions-tracker-host-service-install-tracker-host-command-error';

test('Extends Error and preserves the command failure message', () => {
	const err = new TrackerHostCommandError('launchctl exited 1');

	expect(err instanceof Error).toBe(true);
	expect(err instanceof TrackerHostCommandError).toBe(true);
	expect(err.message).toBe('launchctl exited 1');
	expect(err.name).toBe('Error');

	recordExampleCases(
		{
			unitId: UNIT_ID,
			symbol: 'TrackerHostCommandError',
			state: 'extends-error-and-preserves-message',
			evidence: 'examples-cases',
			file: 'extends-error-and-preserves-message.json'
		},
		[
			{
				name: 'command failure message is preserved on Error subclass',
				input: { message: 'launchctl exited 1' },
				output: {
					isError: err instanceof Error,
					isTrackerHostCommandError: err instanceof TrackerHostCommandError,
					message: err.message,
					name: err.name
				}
			}
		]
	);
});

test('Supports default empty message and standard ErrorOptions cause', () => {
	const empty = new TrackerHostCommandError();
	const cause = new Error('enoent');
	const withCause = new TrackerHostCommandError('failed', { cause });

	expect(empty.message).toBe('');
	expect(withCause.message).toBe('failed');
	expect(withCause.cause).toBe(cause);

	recordExampleCases(
		{
			unitId: UNIT_ID,
			symbol: 'TrackerHostCommandError',
			state: 'allows-empty-message-and-cause-option',
			evidence: 'examples-cases',
			file: 'allows-empty-message-and-cause-option.json'
		},
		[
			{
				name: 'default constructor produces empty message',
				input: {},
				output: { message: empty.message }
			},
			{
				name: 'cause option is retained via ErrorOptions',
				input: { message: 'failed', causeMessage: cause.message },
				output: {
					message: withCause.message,
					causeMatches: withCause.cause === cause
				}
			}
		]
	);
});
