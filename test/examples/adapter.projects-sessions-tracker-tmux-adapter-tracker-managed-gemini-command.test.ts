import { homedir } from 'node:os';
import { test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	trackerGeminiCommand,
	trackerGeminiModelAvailable
} from '../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerManagedGeminiCommand';
import { runTrackerHostCommand } from '../../src/adapters/projects-sessions/tracker-host-process-adapter/trackerHostCommand';

vi.mock(
	'../../src/adapters/projects-sessions/tracker-host-process-adapter/trackerHostCommand',
	() => ({
		runTrackerHostCommand: vi.fn()
	})
);

const unitId = 'adapter.projects-sessions-tracker-tmux-adapter-tracker-managed-gemini-command';
const symbol = 'trackerGeminiCommand';
const request = { itemId: 'i1', selection: { model: 'gemini-x', intelligence: 'high' } } as never;

test('managed command pins the model and disables paid credits', () => {
	const built = trackerGeminiCommand({ agy: '/fake/agy' } as never, request, 'do it');
	expect(built).toEqual({
		home: homedir(),
		argv: [
			'/fake/agy',
			'--dangerously-skip-permissions',
			'--model',
			'gemini-x-high',
			'--settings',
			'{"useG1Credits":false,"modelProvider":""}',
			'--print',
			'do it'
		]
	});
	const modelFor = (intelligence?: string) =>
		trackerGeminiCommand(
			{ agy: '/fake/agy' } as never,
			{ itemId: 'i1', selection: { model: 'gemini-x', intelligence } } as never,
			'do it'
		)?.argv[3];
	expect(modelFor('')).toBe('gemini-x-medium');
	expect(modelFor(undefined)).toBe('gemini-x-medium');
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'builds-command',
			evidence: 'examples-cases',
			file: 'builds-command.json'
		},
		[
			{
				name: 'high intelligence pins the model and disables credits',
				input: {
					native: { agy: '/fake/agy' },
					itemId: 'i1',
					model: 'gemini-x',
					intelligence: 'high',
					prompt: 'do it'
				},
				output: { home: '<homedir>', argv: built?.argv }
			},
			{
				name: 'empty intelligence defaults to medium',
				input: { native: { agy: '/fake/agy' }, intelligence: '', prompt: 'do it' },
				output: { modelArgument: modelFor('') }
			},
			{
				name: 'missing intelligence defaults to medium',
				input: { native: { agy: '/fake/agy' }, prompt: 'do it' },
				output: { modelArgument: modelFor(undefined) }
			}
		]
	);
});

test('unavailable agy or egress-restricted item yields no command', () => {
	expect(trackerGeminiCommand({} as never, request, 'p')).toBeUndefined();
	const native = { agy: '/a', egress: { items: ['i1'] } } as never;
	expect(trackerGeminiCommand(native, request, 'p')).toBeUndefined();
	const otherItem = {
		itemId: 'i2',
		selection: { model: 'gemini-x', intelligence: 'high' }
	} as never;
	const allowed = trackerGeminiCommand(native, otherItem, 'p');
	expect(allowed?.argv[0]).toBe('/a');
	recordExampleCases(
		{ unitId, symbol, state: 'unavailable', evidence: 'examples-cases', file: 'unavailable.json' },
		[
			{
				name: 'missing agy binary yields no command',
				input: { native: {}, itemId: 'i1', prompt: 'p' },
				output: null
			},
			{
				name: 'egress-restricted item yields no command',
				input: { native: { agy: '/a', egress: { items: ['i1'] } }, itemId: 'i1', prompt: 'p' },
				output: null
			},
			{
				name: 'unrestricted item keeps the agy binary',
				input: { native: { agy: '/a', egress: { items: ['i1'] } }, itemId: 'i2', prompt: 'p' },
				output: { argv0: allowed?.argv[0] }
			}
		]
	);
});

test('availability requires an exact first-column match from agy models', async () => {
	const signal = new AbortController().signal;
	const command = { home: '/h', argv: ['/fake/agy', '--model', 'gemini-x-high'] };
	const environment = { K: 'v' };
	vi.mocked(runTrackerHostCommand).mockResolvedValueOnce({
		code: 0,
		stdout: '  gemini-x-high  Label\nother\n',
		stderr: ''
	});
	const listed = await trackerGeminiModelAvailable(command, environment, signal);
	expect(listed).toBe(true);
	expect(runTrackerHostCommand).toHaveBeenLastCalledWith(
		'/fake/agy',
		['models'],
		expect.any(AbortSignal),
		{ environment: { K: 'v' } }
	);
	vi.mocked(runTrackerHostCommand).mockResolvedValueOnce({
		code: 0,
		stdout: 'gemini-x-high-extra\n',
		stderr: ''
	});
	const prefixOnly = await trackerGeminiModelAvailable(command, environment, signal);
	expect(prefixOnly).toBe(false);
	vi.mocked(runTrackerHostCommand).mockResolvedValueOnce({
		code: 1,
		stdout: 'gemini-x-high',
		stderr: ''
	});
	const failedExit = await trackerGeminiModelAvailable(command, environment, signal);
	expect(failedExit).toBe(false);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'model-listed',
			evidence: 'examples-cases',
			file: 'model-listed.json'
		},
		[
			{
				name: 'exact first-column match is available',
				input: {
					argv: command.argv,
					listing: '  gemini-x-high  Label\nother\n',
					code: 0,
					environment
				},
				output: listed
			},
			{
				name: 'longer model name is not a match',
				input: { argv: command.argv, listing: 'gemini-x-high-extra\n', code: 0, environment },
				output: prefixOnly
			},
			{
				name: 'non-zero exit is not a match',
				input: { argv: command.argv, listing: 'gemini-x-high', code: 1, environment },
				output: failedExit
			}
		]
	);
});

test('failed listing is unavailable unless the caller aborted', async () => {
	const command = { home: '/h', argv: ['/fake/agy', '--model', 'gemini-x-high'] };
	const environment = {};
	vi.mocked(runTrackerHostCommand).mockRejectedValueOnce(new Error('x'));
	const failed = await trackerGeminiModelAvailable(
		command,
		environment,
		new AbortController().signal
	);
	expect(failed).toBe(false);
	vi.mocked(runTrackerHostCommand).mockRejectedValueOnce(new Error('x'));
	let abortError: unknown;
	try {
		await trackerGeminiModelAvailable(command, environment, AbortSignal.abort());
	} catch (caught) {
		abortError = caught;
	}
	expect((abortError as Error).name).toBe('AbortError');
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'failure-and-abort',
			evidence: 'examples-cases',
			file: 'failure-and-abort.json'
		},
		[
			{
				name: 'failed listing with a live signal is unavailable',
				input: { argv: command.argv, listing: 'rejects with Error("x")', signal: 'live' },
				output: failed
			},
			{
				name: 'aborted caller rejects with the signal reason',
				input: { argv: command.argv, listing: 'rejects with Error("x")', signal: 'aborted' },
				error: (abortError as Error).name
			}
		]
	);
});
