import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { senderConfig } from '../support/xDigestConfig';
import { XDigestSenderConfigValidator } from '../../src/validators/agents-providers/XDigestSenderConfigValidator';
import { ExpectedCliError } from '../../src/core/development-tooling/errors';

const unitId = 'validator.agents-providers-xdigest-sender-config';
const symbol = 'XDigestSenderConfigValidator.parse';
const prefix = 'Invalid X digest sender config: ';

function capturedError(action: () => unknown): ExpectedCliError {
	try {
		action();
	} catch (error) {
		expect(error).toBeInstanceOf(ExpectedCliError);
		if (error instanceof ExpectedCliError) return error;
	}
	throw new Error('Expected X digest sender config parsing to fail');
}

function sourceWith(overrides: Record<string, string>) {
	const config = senderConfig();
	return { ...config, source: { ...config.source, ...overrides } };
}

test('Fills the sender directory and tracker command defaults', () => {
	const input = senderConfig();
	const withoutDefaults = {
		...input,
		source: { host: input.source.host },
		tracker: { item: input.tracker.item }
	};
	const output = new XDigestSenderConfigValidator().parse(withoutDefaults);
	expect(output.source.directory).toBe('.local/share/harness-x-digest/out');
	expect(output.tracker.command).toBe('tracker');
	expect(output.source.host).toBe(input.source.host);
	expect(output.slack).toEqual(input.slack);
	expect(output.tracker.item).toBe(input.tracker.item);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'valid-defaults',
			evidence: 'examples-cases',
			file: 'valid-defaults.json'
		},
		[
			{
				name: 'fills sender directory and tracker command defaults',
				input: withoutDefaults,
				output
			}
		]
	);
});

test('Refuses a source directory that contains a parent segment', () => {
	const input = sourceWith({ directory: 'a/../b' });
	const error = capturedError(() => new XDigestSenderConfigValidator().parse(input));
	expect(error.name).toBe('ExpectedCliError');
	expect(error.message).toBe(`${prefix}source.directory must not contain ..`);
	const dotted = sourceWith({ directory: 'a/..b' });
	const output = new XDigestSenderConfigValidator().parse(dotted);
	expect(output.source.directory).toBe('a/..b');
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'no-parent-dirs',
			evidence: 'examples-cases',
			file: 'no-parent-dirs.json'
		},
		[
			{ name: 'refuses a parent segment', input, error: error.message },
			{ name: 'accepts a dotted segment', input: dotted, output }
		]
	);
});

test('Refuses shell characters and absolute paths in host or directory', () => {
	const cases = [
		{
			name: 'refuses a shell metacharacter host',
			input: sourceWith({ host: 'x;rm' }),
			prefix: `${prefix}source.host `
		},
		{
			name: 'refuses an option-like host',
			input: sourceWith({ host: '-oProxy' }),
			prefix: `${prefix}source.host `
		},
		{
			name: 'refuses an absolute directory',
			input: sourceWith({ directory: '/abs' }),
			prefix: `${prefix}source.directory `
		},
		{
			name: 'refuses a directory with a space',
			input: sourceWith({ directory: 'a b' }),
			prefix: `${prefix}source.directory `
		}
	];
	const recorded = cases.map(({ name, input, prefix: expected }) => {
		const error = capturedError(() => new XDigestSenderConfigValidator().parse(input));
		expect(error.message.startsWith(expected)).toBe(true);
		return { name, input, error: error.message };
	});
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'shell-unsafe',
			evidence: 'examples-cases',
			file: 'shell-unsafe.json'
		},
		recorded
	);
});

test('Refuses a Slack channel that is not a direct message', () => {
	const input = { ...senderConfig(), slack: { ...senderConfig().slack, channel: 'C1' } };
	const error = capturedError(() => new XDigestSenderConfigValidator().parse(input));
	expect(error.message.startsWith(`${prefix}slack.channel `)).toBe(true);
	recordExampleCases(
		{ unitId, symbol, state: 'dm-only', evidence: 'examples-cases', file: 'dm-only.json' },
		[{ name: 'refuses a channel destination', input, error: error.message }]
	);
});

test('Refuses unknown keys such as a credential', () => {
	const input = { ...senderConfig(), token: 'fake' };
	const error = capturedError(() => new XDigestSenderConfigValidator().parse(input));
	expect(error.name).toBe('ExpectedCliError');
	expect(error.message.startsWith(prefix)).toBe(true);
	recordExampleCases(
		{ unitId, symbol, state: 'strict', evidence: 'examples-cases', file: 'strict.json' },
		[{ name: 'refuses an unknown credential key', input, error: error.message }]
	);
});
