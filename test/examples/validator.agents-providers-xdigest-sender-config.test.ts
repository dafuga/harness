import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { senderConfig } from '../support/xDigestConfig';
import { XDigestSenderConfigValidator } from '../../src/validators/agents-providers/XDigestSenderConfigValidator';
import { ExpectedCliError } from '../../src/core/development-tooling/errors';

const unitId = 'validator.agents-providers-xdigest-sender-config';
const symbol = 'XDigestSenderConfigValidator.parse';

function capturedError(action: () => unknown): ExpectedCliError {
	try {
		action();
	} catch (error) {
		expect(error).toBeInstanceOf(ExpectedCliError);
		if (error instanceof ExpectedCliError) return error;
	}
	throw new Error('Expected X digest sender config parsing to fail');
}

function withSource(source: Record<string, unknown>) {
	return { ...senderConfig(), source: { ...senderConfig().source, ...source } };
}

test('A valid config parses and defaults are filled', () => {
	const base = senderConfig();
	const input = {
		...base,
		source: { host: base.source.host },
		tracker: { item: base.tracker.item }
	};
	const output = new XDigestSenderConfigValidator().parse(input);
	expect(output.source.directory).toBe('.local/share/harness-x-digest/out');
	expect(output.tracker.command).toBe('tracker');
	expect(output.source.host).toBe(base.source.host);
	expect(output.slack).toEqual(base.slack);
	expect(output.tracker.item).toBe(base.tracker.item);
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
				name: 'fills source directory and tracker command',
				input,
				output: { sourceDirectory: output.source.directory, trackerCommand: output.tracker.command }
			}
		]
	);
});

test('A directory with .. is refused', () => {
	const input = withSource({ directory: 'a/../b' });
	const error = capturedError(() => new XDigestSenderConfigValidator().parse(input));
	expect(error.name).toBe('ExpectedCliError');
	expect(error.message).toBe(
		'Invalid X digest sender config: source.directory must not contain ..'
	);
	const dotted = new XDigestSenderConfigValidator().parse(withSource({ directory: 'a/..b' }));
	expect(dotted.source.directory).toBe('a/..b');
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'no-parent-dirs',
			evidence: 'examples-cases',
			file: 'no-parent-dirs.json'
		},
		[
			{ name: 'refuses a parent segment', input, output: { error: error.message } },
			{
				name: 'accepts a dotted name',
				input: withSource({ directory: 'a/..b' }),
				output: { directory: dotted.source.directory }
			}
		]
	);
});

test('Shell characters in host or directory are refused', () => {
	const cases = [
		{ key: 'host', value: 'x;rm', prefix: 'source.host ' },
		{ key: 'host', value: '-oProxy', prefix: 'source.host ' },
		{ key: 'directory', value: '/abs', prefix: 'source.directory ' },
		{ key: 'directory', value: 'a b', prefix: 'source.directory ' }
	];
	const results = cases.map(({ key, value, prefix }) => {
		const input = withSource({ [key]: value });
		const error = capturedError(() => new XDigestSenderConfigValidator().parse(input));
		expect(error.message.startsWith(`Invalid X digest sender config: ${prefix}`)).toBe(true);
		return {
			name: `${key} ${JSON.stringify(value)} is refused`,
			input,
			output: { error: error.message }
		};
	});
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'shell-unsafe',
			evidence: 'examples-cases',
			file: 'shell-unsafe.json'
		},
		results
	);
});

test('The Slack destination must be a direct message', () => {
	const base = senderConfig();
	const input = { ...base, slack: { ...base.slack, channel: 'C1' } };
	const error = capturedError(() => new XDigestSenderConfigValidator().parse(input));
	expect(error.message.startsWith('Invalid X digest sender config: slack.channel ')).toBe(true);
	recordExampleCases(
		{ unitId, symbol, state: 'dm-only', evidence: 'examples-cases', file: 'dm-only.json' },
		[{ name: 'a channel id is refused', input, output: { error: error.message } }]
	);
});

test('Unknown keys are refused', () => {
	const input = { ...senderConfig(), token: 'fake' };
	const error = capturedError(() => new XDigestSenderConfigValidator().parse(input));
	expect(error.message.startsWith('Invalid X digest sender config: ')).toBe(true);
	recordExampleCases(
		{ unitId, symbol, state: 'strict', evidence: 'examples-cases', file: 'strict.json' },
		[{ name: 'an unknown key is refused', input, output: { error: error.message } }]
	);
});
