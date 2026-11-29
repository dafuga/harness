import { test } from 'vitest';
import { z } from 'zod';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { ProjectAssistantConfigValidator } from '../../src/validators/agents-providers/ProjectAssistantConfigValidator';
import type { UntrustedValue } from '../../src/core/agents-providers/projectAssistant.types';

const config = {
	project: 'harness',
	displayName: 'Harness',
	github: {
		owner: 'example-org',
		repo: 'harness',
		appId: '12345',
		installationId: '67890',
		stagingBranch: 'staging',
		mainBranch: 'main'
	},
	tracker: { agent: 'harness', owner: 'Harness Bot' },
	health: { web: 'https://example.com/health' },
	writers: ['U123ABC'],
	answerChannels: ['C123ABC'],
	answerDirectMessages: true
};

function expectZodError(input: UntrustedValue): z.ZodError {
	let error: unknown;
	try {
		new ProjectAssistantConfigValidator().parse(input);
	} catch (caught) {
		error = caught;
	}
	expect(error).toBeInstanceOf(z.ZodError);
	if (!(error instanceof z.ZodError)) {
		throw new Error('Expected ProjectAssistantConfigValidator.parse to throw ZodError');
	}
	return error;
}

test('Parses a complete assistant configuration', () => {
	const output = new ProjectAssistantConfigValidator().parse(config);
	expect(output).toEqual(config);
	recordExampleCases(
		{
			unitId: 'validator.agents-providers-project-assistant-config',
			symbol: 'ProjectAssistantConfigValidator.parse',
			state: 'parses-a-complete-assistant-configuration',
			evidence: 'examples-cases',
			file: 'parses-a-complete-assistant-configuration.json'
		},
		[{ name: 'complete project assistant configuration', input: config, output }]
	);
});

test('Rejects a plain HTTP health URL or no answer channel', () => {
	const httpConfig = { ...config, health: { web: 'http://example.com/health' } };
	const httpError = expectZodError(httpConfig);
	const noChannelConfig = { ...config, answerChannels: [] };
	const noChannelError = expectZodError(noChannelConfig);
	recordExampleCases(
		{
			unitId: 'validator.agents-providers-project-assistant-config',
			symbol: 'ProjectAssistantConfigValidator.parse',
			state: 'rejects-a-plain-http-health-url-or-no-answer-channel',
			evidence: 'examples-cases',
			file: 'rejects-a-plain-http-health-url-or-no-answer-channel.json'
		},
		[
			{
				name: 'HTTP health URL is rejected',
				input: httpConfig,
				error: { name: httpError.name, message: httpError.message }
			},
			{
				name: 'empty answer channel list is rejected',
				input: noChannelConfig,
				error: { name: noChannelError.name, message: noChannelError.message }
			}
		]
	);
});

test('Rejects unknown keys such as a credential', () => {
	const input = { ...config, token: 'secret-value' };
	const error = expectZodError(input);
	recordExampleCases(
		{
			unitId: 'validator.agents-providers-project-assistant-config',
			symbol: 'ProjectAssistantConfigValidator.parse',
			state: 'rejects-unknown-keys-such-as-a-credential',
			evidence: 'examples-cases',
			file: 'rejects-unknown-keys-such-as-a-credential.json'
		},
		[
			{
				name: 'extra top-level token key is rejected',
				input,
				error: { name: error.name, message: error.message }
			}
		]
	);
});
