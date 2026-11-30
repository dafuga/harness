import { test } from 'vitest';
import { ProjectAssistantError } from '../../src/core/agents-providers/ProjectAssistantError';
import { recordExampleCases } from '../support/recordExampleCases';
import { expect } from '../verificationExpect';

const unitId = 'function.agents-providers-project-assistant-error';
const symbol = 'ProjectAssistantError';

test('Extends Error and preserves the refusal message', () => {
	const err = new ProjectAssistantError('Project is not configured');

	expect(err instanceof Error).toBe(true);
	expect(err instanceof ProjectAssistantError).toBe(true);
	expect(err.message).toBe('Project is not configured');
	expect(err.name).toBe('Error');

	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'extends-error-and-preserves-safe-message',
			evidence: 'examples-cases',
			file: 'extends-error-and-preserves-safe-message.json'
		},
		[
			{
				name: 'Constructs a refusal error extending Error with preserved message',
				input: { message: 'Project is not configured' },
				output: {
					isError: err instanceof Error,
					isProjectAssistantError: err instanceof ProjectAssistantError,
					message: err.message,
					name: err.name
				}
			}
		]
	);
});

test('Supports default empty message and standard ErrorOptions cause', () => {
	const empty = new ProjectAssistantError();
	const cause = new Error('inner');
	const withCause = new ProjectAssistantError('refused', { cause });

	expect(empty.message).toBe('');
	expect(withCause.message).toBe('refused');
	expect(withCause.cause).toBe(cause);

	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'allows-empty-message-and-cause-option',
			evidence: 'examples-cases',
			file: 'allows-empty-message-and-cause-option.json'
		},
		[
			{
				name: 'Constructs with default empty message',
				input: {},
				output: { message: empty.message }
			},
			{
				name: 'Constructs with message and ErrorOptions cause',
				input: { message: 'refused', causeMessage: cause.message },
				output: {
					message: withCause.message,
					causePreserved: withCause.cause === cause
				}
			}
		]
	);
});
