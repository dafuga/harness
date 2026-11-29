import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { XDigestConfigValidator } from '../../src/validators/agents-providers/XDigestConfigValidator';
import { ExpectedCliError } from '../../src/core/development-tooling/errors';

const validConfig = {
	profile: 'daniel',
	viewer: { url: 'https://x.example.com', port: 8443, hosts: ['box'] },
	tracker: { item: 'abc123' }
};

function capturedError(action: () => unknown): ExpectedCliError {
	try {
		action();
	} catch (error) {
		expect(error).toBeInstanceOf(ExpectedCliError);
		if (error instanceof ExpectedCliError) return error;
	}
	throw new Error('Expected X digest config parsing to fail');
}

test('Fills the tracker command and limit defaults', () => {
	const input = validConfig;
	const output = new XDigestConfigValidator().parse(input);
	expect(output.tracker).toEqual({ item: 'abc123', command: 'tracker' });
	expect(output.limits).toEqual({ mentions: 20, following: 10, forYou: 8, scan: 60 });
	expect(output.outbox).toBeUndefined();
	recordExampleCases(
		{
			unitId: 'validator.agents-providers-xdigest-config',
			symbol: 'XDigestConfigValidator.parse',
			state: 'fills-tracker-command-and-limit-defaults',
			evidence: 'examples-cases',
			file: 'fills-tracker-command-and-limit-defaults.json'
		},
		[
			{
				name: 'fills config defaults',
				input,
				output: { ...output, outboxPresent: output.outbox !== undefined }
			}
		]
	);
});

test('Rejects a privileged viewer port', () => {
	const input = { ...validConfig, viewer: { ...validConfig.viewer, port: 80 } };
	const error = capturedError(() => new XDigestConfigValidator().parse(input));
	expect(error.message).toMatch(/^Invalid X digest config: viewer\.port /);
	recordExampleCases(
		{
			unitId: 'validator.agents-providers-xdigest-config',
			symbol: 'XDigestConfigValidator.parse',
			state: 'rejects-a-privileged-viewer-port',
			evidence: 'examples-cases',
			file: 'rejects-a-privileged-viewer-port.json'
		},
		[{ name: 'rejects a privileged port', input, output: { error: error.message } }]
	);
});

test('Rejects an unknown credential key', () => {
	const input = { ...validConfig, token: 'secret' };
	const error = capturedError(() => new XDigestConfigValidator().parse(input));
	expect(error.message).toMatch(/^Invalid X digest config:/);
	expect(error.message).toContain('token');
	recordExampleCases(
		{
			unitId: 'validator.agents-providers-xdigest-config',
			symbol: 'XDigestConfigValidator.parse',
			state: 'rejects-an-unknown-credential-key',
			evidence: 'examples-cases',
			file: 'rejects-an-unknown-credential-key.json'
		},
		[
			{
				name: 'rejects an unknown credential key',
				input,
				output: { error: error.message }
			}
		]
	);
});
