import { test } from 'vitest';
import { ExpectedCliError } from '../../src/core/development-tooling/errors';
import { XDigestSenderConfigValidator } from '../../src/validators/agents-providers/XDigestSenderConfigValidator';
import { recordExampleCases } from '../support/recordExampleCases';
import { expect } from '../verificationExpect';

const validator = new XDigestSenderConfigValidator();
const recorded = {
	unitId: 'validator.agents-providers-xdigest-sender-config',
	symbol: 'XDigestSenderConfigValidator.parse',
	evidence: 'examples-cases'
};

function config() {
	return {
		source: { host: 'box' },
		slack: {
			installation: {
				installationId: 'inst-1',
				project: 'harness',
				environment: 'prod',
				workspaceId: 'T123',
				botId: 'B123',
				botUserId: 'U123'
			},
			channel: 'D123',
			secret: { project: 'harness', name: 'slack-bot' }
		},
		tracker: { item: 'abc123' }
	};
}

test('Fills the default directory and tracker command', () => {
	const input = config();
	const output = validator.parse(input);
	expect(output).toEqual({
		source: { host: 'box', directory: '.local/share/harness-x-digest/out' },
		slack: input.slack,
		tracker: { item: 'abc123', command: 'tracker' }
	});
	recordExampleCases(
		{
			...recorded,
			state: 'fills-the-default-directory-and-tracker-command',
			file: 'fills-the-default-directory-and-tracker-command.json'
		},
		[{ name: 'defaulted sender config', input, output }]
	);
});

test('Refuses a channel that is not a direct message', () => {
	const input = config();
	input.slack.channel = 'C123';
	let error: unknown;
	try {
		validator.parse(input);
	} catch (caught) {
		error = caught;
	}
	expect(error).toBeInstanceOf(ExpectedCliError);
	expect(error).toHaveProperty(
		'message',
		expect.stringMatching(/^Invalid X digest sender config: slack\.channel /u)
	);
	const actualError =
		error instanceof ExpectedCliError ? { name: error.name, message: error.message } : null;
	recordExampleCases(
		{
			...recorded,
			state: 'refuses-a-channel-that-is-not-a-direct-message',
			file: 'refuses-a-channel-that-is-not-a-direct-message.json'
		},
		[{ name: 'channel must be a direct message', input, error: actualError }]
	);
});

test('Refuses a source directory that climbs with dot dot', () => {
	const defaults = config();
	const input = { ...defaults, source: { ...defaults.source, directory: 'a/../b' } };
	let error: unknown;
	try {
		validator.parse(input);
	} catch (caught) {
		error = caught;
	}
	expect(error).toBeInstanceOf(ExpectedCliError);
	expect(error).toHaveProperty(
		'message',
		'Invalid X digest sender config: source.directory must not contain ..'
	);
	const actualError =
		error instanceof ExpectedCliError ? { name: error.name, message: error.message } : null;
	recordExampleCases(
		{
			...recorded,
			state: 'refuses-a-source-directory-that-climbs-with-dot-dot',
			file: 'refuses-a-source-directory-that-climbs-with-dot-dot.json'
		},
		[{ name: 'directory must not climb', input, error: actualError }]
	);
});
