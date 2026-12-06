/** These states pass synthetic attempt tokens to the unit and record its returned session id. */
import { test } from 'vitest';
import { recordExampleCases } from '../support/recordExampleCases';
import { expect } from '../verificationExpect';
import { trackerClaudeSessionId } from '../../src/utils/projects-sessions/trackerClaudeSessionId';

const recorded = {
	unitId: 'function.projects-sessions-tracker-claude-session-id',
	symbol: 'trackerClaudeSessionId',
	evidence: 'examples-cases'
};

test('Formats a valid lowercase hexadecimal attempt identifier', () => {
	const token = '0123456789abcdef'.repeat(4);
	const output = trackerClaudeSessionId(token);
	expect(output).toBe('01234567-89ab-4def-8123-456789abcdef');
	const secondToken = 'f'.repeat(64);
	const secondOutput = trackerClaudeSessionId(secondToken);
	expect(secondOutput).toBe('ffffffff-ffff-4fff-8fff-ffffffffffff');
	recordExampleCases(
		{
			...recorded,
			state: 'formats-a-valid-lowercase-hexadecimal-attempt-identifier',
			file: 'formats-a-valid-lowercase-hexadecimal-attempt-identifier.json'
		},
		[
			{ name: 'Formats patterned token', input: { token }, output },
			{ name: 'Formats repeated f token', input: { token: secondToken }, output: secondOutput }
		]
	);
});

test('Keeps only the leading half for the session identifier', () => {
	const token = '0'.repeat(32) + '1'.repeat(32);
	const output = trackerClaudeSessionId(token);
	expect(output).toBe('00000000-0000-4000-8000-000000000000');
	const secondToken = '0'.repeat(32) + '2'.repeat(32);
	const secondOutput = trackerClaudeSessionId(secondToken);
	expect(secondOutput).toBe('00000000-0000-4000-8000-000000000000');
	recordExampleCases(
		{
			...recorded,
			state: 'keeps-only-the-leading-half-for-the-session-identifier',
			file: 'keeps-only-the-leading-half-for-the-session-identifier.json'
		},
		[
			{ name: 'Ignores repeated one suffix', input: { token }, output },
			{ name: 'Ignores repeated two suffix', input: { token: secondToken }, output: secondOutput }
		]
	);
});

test('Rejects invalid length or characters', () => {
	const tokens = [
		'',
		'a'.repeat(63),
		'a'.repeat(65),
		'A'.repeat(64),
		'g' + 'a'.repeat(63),
		' '.repeat(64)
	];
	const outputs = tokens.map((token) => {
		const output = trackerClaudeSessionId(token);
		expect(output).toBeUndefined();
		return { name: `Rejects token length ${token.length}`, input: { token }, output };
	});
	recordExampleCases(
		{
			...recorded,
			state: 'rejects-invalid-length-or-characters',
			file: 'rejects-invalid-length-or-characters.json'
		},
		outputs
	);
});
