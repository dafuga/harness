import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { nativeTrackerJobRequest } from '../../src/commands/projects-sessions/tracker-command/nativeTrackerJobRequest';

const unitId = 'command.projects-sessions-tracker-command-native-tracker-job-request';
const evidence = 'examples-cases';

function record(state: string, cases: Parameters<typeof recordExampleCases>[1]): void {
	recordExampleCases(
		{ unitId, symbol: 'nativeTrackerJobRequest', evidence, state, file: `${state}.json` },
		cases
	);
}

function captureTypeError(run: () => unknown, message: string): TypeError {
	try {
		run();
	} catch (error) {
		expect(error).toBeInstanceOf(TypeError);
		expect(error).toHaveProperty('message', message);
		if (error instanceof TypeError) return error;
	}
	throw new Error(`Expected TypeError: ${message}`);
}

test('job list with no id requests the job collection', () => {
	const input = { args: ['list'], values: {} };
	const output = nativeTrackerJobRequest(input.args, input.values);
	expect(output).toEqual({ method: 'GET', path: '/jobs' });
	record('job-list-gets-all-jobs', [{ name: 'list jobs', input, output }]);
});

test('job set posts the command, wake-on and timeout', () => {
	const input = {
		args: ['set', 'nightly'],
		values: { cmd: 'echo hi', 'wake-on': 'finding', timeout: '30' }
	};
	const output = nativeTrackerJobRequest(input.args, input.values);
	expect(output).toEqual({
		method: 'POST',
		path: '/jobs/nightly',
		body: { cmd: 'echo hi', wake_on: 'finding', timeout_s: '30' }
	});
	record('job-set-posts-settings-body', [{ name: 'set job settings', input, output }]);
});

test('job set with no flags still posts, with undefined fields', () => {
	const input = { args: ['set', 'nightly'], values: {} };
	const output = nativeTrackerJobRequest(input.args, input.values);
	expect(output.method).toBe('POST');
	expect(output.path).toBe('/jobs/nightly');
	expect(output.body).toEqual({ cmd: undefined, wake_on: undefined, timeout_s: undefined });
	record('job-set-without-settings-has-undefined-body-fields', [
		{
			name: 'set without settings has undefined body values',
			input,
			output: {
				method: output.method,
				path: output.path,
				body: {
					cmdPresent: output.body?.cmd !== undefined,
					wakeOnPresent: output.body?.wake_on !== undefined,
					timeoutPresent: output.body?.timeout_s !== undefined
				}
			}
		}
	]);
});

test('job rm deletes and job test posts to the /test route, with the id URL-encoded', () => {
	const removeInput = { args: ['rm', 'a b/c'], values: {} };
	const removeOutput = nativeTrackerJobRequest(removeInput.args, removeInput.values);
	expect(removeOutput).toEqual({
		method: 'DELETE',
		path: '/jobs/a%20b%2Fc',
		body: undefined
	});
	const testInput = { args: ['test', 'nightly'], values: {} };
	const testOutput = nativeTrackerJobRequest(testInput.args, testInput.values);
	expect(testOutput).toEqual({ method: 'POST', path: '/jobs/nightly/test', body: undefined });
	record('job-rm-deletes-and-test-posts-with-suffix', [
		{
			name: 'remove encoded job id',
			input: removeInput,
			output: {
				method: removeOutput.method,
				path: removeOutput.path,
				bodyPresent: removeOutput.body !== undefined
			}
		},
		{
			name: 'test job route',
			input: testInput,
			output: {
				method: testOutput.method,
				path: testOutput.path,
				bodyPresent: testOutput.body !== undefined
			}
		}
	]);
});

test('cmd, wake-on or timeout flags are rejected unless the mode is set', () => {
	const inputs = [
		{ args: ['rm', 'nightly'], values: { cmd: 'echo hi' } },
		{ args: ['list'], values: { 'wake-on': 'fail' } },
		{ args: ['test', 'x'], values: { timeout: '5' } }
	];
	const cases = inputs.map((input) => {
		const error = captureTypeError(
			() => nativeTrackerJobRequest(input.args, input.values),
			'job settings require job set'
		);
		return {
			name: `reject settings for ${input.args[0]}`,
			input,
			error: { name: error.name, message: error.message }
		};
	});
	record('settings-without-set-are-rejected', cases);
});

test('a missing id, extra words or an unknown mode throw the usage text', () => {
	const inputs = [
		[],
		['rm'],
		['set'],
		['list', 'x'],
		['rm', 'a', 'extra'],
		['frobnicate', 'a']
	].map((args) => ({ args, values: {} }));
	const cases = inputs.map((input) => {
		const error = captureTypeError(
			() => nativeTrackerJobRequest(input.args, input.values),
			'usage: tracker job list|set|rm|test'
		);
		return {
			name: `reject ${input.args.join(' ') || 'missing mode'}`,
			input,
			error: { name: error.name, message: error.message }
		};
	});
	record('bad-shapes-throw-usage', cases);
});
