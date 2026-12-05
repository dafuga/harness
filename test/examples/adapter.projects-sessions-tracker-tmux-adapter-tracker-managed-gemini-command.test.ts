import { test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	trackerGeminiCommand,
	trackerGeminiModelAvailable
} from '../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerManagedGeminiCommand';
import { runTrackerHostCommand } from '../../src/adapters/projects-sessions/tracker-host-process-adapter/trackerHostCommand';
import { homedir } from 'node:os';

vi.mock(
	'../../src/adapters/projects-sessions/tracker-host-process-adapter/trackerHostCommand',
	() => ({
		runTrackerHostCommand: vi.fn()
	})
);

const unitId = 'adapter.projects-sessions-tracker-tmux-adapter-tracker-managed-gemini-command';
const symbol = 'trackerGeminiCommand';
const request = { itemId: 'i1', selection: { model: 'gemini-x', intelligence: 'high' } } as never;
const command = { home: '/h', argv: ['/fake/agy', '--model', 'gemini-x-high'] };

function commandFor(intelligence: string | undefined) {
	const selection = { model: 'gemini-x', intelligence } as never;
	return trackerGeminiCommand(
		{ agy: '/fake/agy' } as never,
		{ itemId: 'i1', selection } as never,
		'do it'
	);
}

test('builds command pins the model and disables paid credits', () => {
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
			'--prompt-interactive',
			'do it'
		]
	});
	const modelOf = (value: string | undefined) => commandFor(value)?.argv[3];
	expect(modelOf('')).toBe('gemini-x-medium');
	expect(modelOf(undefined)).toBe('gemini-x-medium');
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'builds-command',
			evidence: 'examples-cases',
			file: 'builds-command.json'
		},
		[
			{ name: 'high intelligence pins the model', input: request, output: built },
			{ name: 'empty intelligence defaults to medium', input: 'gemini-x', output: modelOf('') },
			{
				name: 'undefined intelligence defaults to medium',
				input: 'gemini-x',
				output: modelOf(undefined)
			}
		]
	);
});

test('unavailable without agy or for egress-restricted items', () => {
	const none = trackerGeminiCommand({} as never, request, 'p');
	const restricted = { agy: '/a', egress: { items: ['i1'] } } as never;
	const blocked = trackerGeminiCommand(restricted, request, 'p');
	const allowed = trackerGeminiCommand(
		restricted,
		{ ...(request as object), itemId: 'i2' } as never,
		'p'
	);
	expect(none).toBeUndefined();
	expect(blocked).toBeUndefined();
	expect(allowed?.argv[0]).toBe('/a');
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'unavailable',
			evidence: 'examples-cases',
			file: 'unavailable.json'
		},
		[
			{ name: 'no agy binary yields undefined', input: {}, output: none },
			{ name: 'egress-restricted item yields undefined', input: 'i1', output: blocked },
			{ name: 'unrestricted item keeps agy path', input: 'i2', output: allowed?.argv[0] }
		]
	);
});

test('availability needs an exact first-column model match', async () => {
	const signal = new AbortController().signal;
	const run = vi.mocked(runTrackerHostCommand);
	run.mockResolvedValueOnce({ code: 0, stdout: '  gemini-x-high  Label\nother\n', stderr: '' });
	const listed = await trackerGeminiModelAvailable(command, { K: 'v' }, signal);
	expect(listed).toBe(true);
	expect(run).toHaveBeenCalledWith('/fake/agy', ['models'], expect.any(AbortSignal), {
		environment: { K: 'v' }
	});
	run.mockResolvedValueOnce({ code: 0, stdout: 'gemini-x-high-extra\n', stderr: '' });
	const prefixOnly = await trackerGeminiModelAvailable(command, { K: 'v' }, signal);
	run.mockResolvedValueOnce({ code: 1, stdout: 'gemini-x-high', stderr: '' });
	const failedListing = await trackerGeminiModelAvailable(command, { K: 'v' }, signal);
	expect(prefixOnly).toBe(false);
	expect(failedListing).toBe(false);
	recordExampleCases(
		{
			unitId,
			symbol: 'trackerGeminiModelAvailable',
			state: 'model-listed',
			evidence: 'examples-cases',
			file: 'model-listed.json'
		},
		[
			{ name: 'exact first-column model is listed', input: 'gemini-x-high', output: listed },
			{ name: 'longer model name is not listed', input: 'gemini-x-high-extra', output: prefixOnly },
			{ name: 'nonzero exit is not listed', input: 'code 1', output: failedListing }
		]
	);
});

test('failed listing is false unless the caller aborted', async () => {
	const run = vi.mocked(runTrackerHostCommand);
	run.mockRejectedValueOnce(new Error('x'));
	const live = await trackerGeminiModelAvailable(command, {}, new AbortController().signal);
	const aborted = new AbortController();
	aborted.abort();
	run.mockRejectedValueOnce(new Error('x'));
	const rejection = await trackerGeminiModelAvailable(command, {}, aborted.signal).catch(
		(error: unknown) => error
	);
	expect(live).toBe(false);
	expect(rejection).toBe(aborted.signal.reason);
	expect((rejection as Error).name).toBe('AbortError');
	recordExampleCases(
		{
			unitId,
			symbol: 'trackerGeminiModelAvailable',
			state: 'failure-and-abort',
			evidence: 'examples-cases',
			file: 'failure-and-abort.json'
		},
		[
			{ name: 'failed listing with live signal is false', input: 'live', output: live },
			{
				name: 'failed listing after abort rejects',
				input: 'aborted',
				error: (rejection as Error).name
			}
		]
	);
});
