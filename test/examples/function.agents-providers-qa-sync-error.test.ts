import { test } from 'vitest';
import { QaSyncError } from '../../src/core/agents-providers/QaSyncError';
import { recordExampleCases } from '../support/recordExampleCases';
import { expect } from '../verificationExpect';

const unitId = 'function.agents-providers-qa-sync-error';
const symbol = 'QaSyncError';

test('Extends Error, sets readonly name to QaSyncError, and preserves message', () => {
	const err = new QaSyncError('QA sync refused');

	expect(err instanceof Error).toBe(true);
	expect(err instanceof QaSyncError).toBe(true);
	expect(err.name).toBe('QaSyncError');
	expect(err.message).toBe('QA sync refused');
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'sets-name-to-qa-sync-error-and-preserves-message',
			evidence: 'examples-cases',
			file: 'sets-name-to-qa-sync-error-and-preserves-message.json'
		},
		[
			{
				name: 'QA sync refusal carries name and message',
				input: { message: 'QA sync refused' },
				output: {
					isError: err instanceof Error,
					isQaSyncError: err instanceof QaSyncError,
					name: err.name,
					message: err.message
				}
			}
		]
	);
});

test('Preserves name QaSyncError with empty message and standard ErrorOptions cause', () => {
	const empty = new QaSyncError();
	const cause = new Error('raw');
	const withCause = new QaSyncError('safe refusal', { cause });

	expect(empty.name).toBe('QaSyncError');
	expect(empty.message).toBe('');
	expect(withCause.name).toBe('QaSyncError');
	expect(withCause.message).toBe('safe refusal');
	expect(withCause.cause).toBe(cause);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'keeps-qa-sync-error-name-with-empty-message-and-cause',
			evidence: 'examples-cases',
			file: 'keeps-qa-sync-error-name-with-empty-message-and-cause.json'
		},
		[
			{
				name: 'empty QaSyncError keeps name and empty message',
				input: {},
				output: { name: empty.name, message: empty.message }
			},
			{
				name: 'QaSyncError preserves ErrorOptions cause',
				input: { message: 'safe refusal', cause: 'Error(raw)' },
				output: {
					name: withCause.name,
					message: withCause.message,
					hasCause: withCause.cause === cause
				}
			}
		]
	);
});
