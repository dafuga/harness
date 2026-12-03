import { test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { readFileSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import {
	requireHostCommand,
	writeHostFiles
} from '../../src/services/projects-sessions/tracker-host-service-install/hostFileWrites';
import { TrackerHostCommandError } from '../../src/services/projects-sessions/tracker-host-service-install/TrackerHostCommandError';
import type { TrackerHostInstallPorts } from '../../src/services/projects-sessions/TrackerHostInstallService.types';
import { createTempDirectorySync } from '../support/temporary';

const unitId = 'service.projects-sessions-tracker-host-service-install-host-file-writes';

function failureOf(action: () => void): unknown {
	try {
		action();
	} catch (error) {
		return error;
	}
	return undefined;
}

function describeFailure(failure: unknown): unknown {
	return failure instanceof Error ? { name: failure.name, message: failure.message } : failure;
}

test('Writes each file with its parent folders and owner-only mode', () => {
	const dir = createTempDirectorySync('host-file-writes-');
	const path = join(dir, 'a', 'b', 'unit.plist');
	let result: unknown;
	let content = '';
	let mode = '';
	try {
		result = writeHostFiles([{ path, content: 'hello' }]);
		content = readFileSync(path, 'utf8');
		mode = (statSync(path).mode & 0o777).toString(8);
		expect(content).toBe('hello');
		expect(statSync(path).mode & 0o777).toBe(0o600);
		expect(result).toBeUndefined();
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
	recordExampleCases(
		{
			unitId,
			symbol: 'writeHostFiles',
			state: 'writes-files-with-parents-owner-only',
			evidence: 'examples-cases',
			file: 'writes-files-with-parents-owner-only.json'
		},
		[
			{
				name: 'one file under two missing parent folders is written with owner-only mode',
				input: { files: [{ path: 'a/b/unit.plist', content: 'hello' }] },
				output: { returnsValue: result !== undefined, observed: { content, mode } }
			}
		]
	);
});

test('requireHostCommand passes when the command exits zero', () => {
	const run = vi.fn(() => ({ status: 0, stdout: '' }));
	const ports: TrackerHostInstallPorts = { run, start: vi.fn() };
	let result: unknown;
	expect(() => {
		result = requireHostCommand(ports, 'launchctl', ['list']);
	}).not.toThrow();
	expect(run).toHaveBeenCalledTimes(1);
	expect(run).toHaveBeenCalledWith('launchctl', ['list']);
	expect(result).toBeUndefined();
	recordExampleCases(
		{
			unitId,
			symbol: 'requireHostCommand',
			state: 'require-host-command-passes-on-zero-status',
			evidence: 'examples-cases',
			file: 'require-host-command-passes-on-zero-status.json'
		},
		[
			{
				name: 'a zero exit status passes without throwing',
				input: { command: 'launchctl', args: ['list'], status: 0 },
				output: { returnsValue: result !== undefined, runCalls: run.mock.calls }
			}
		]
	);
});

test('requireHostCommand throws when the command fails', () => {
	const args = ['bootstrap', 'gui/501', 'x.plist'];
	const message = 'launchctl bootstrap gui/501 x.plist failed';
	const exitOne = vi.fn(() => ({ status: 1, stdout: '' }));
	const exitNull = vi.fn(() => ({ status: null, stdout: '' }));
	const failedPorts: TrackerHostInstallPorts = { run: exitOne, start: vi.fn() };
	const nullPorts: TrackerHostInstallPorts = { run: exitNull, start: vi.fn() };

	const failure = failureOf(() => requireHostCommand(failedPorts, 'launchctl', args));
	expect(failure).toBeInstanceOf(TrackerHostCommandError);
	expect(failure).toHaveProperty('message', message);
	expect(exitOne).toHaveBeenCalledWith('launchctl', args);

	const nullFailure = failureOf(() => requireHostCommand(nullPorts, 'launchctl', args));
	expect(nullFailure).toBeInstanceOf(TrackerHostCommandError);
	expect(exitNull).toHaveBeenCalledWith('launchctl', args);

	recordExampleCases(
		{
			unitId,
			symbol: 'requireHostCommand',
			state: 'require-host-command-throws-on-failure',
			evidence: 'examples-cases',
			file: 'require-host-command-throws-on-failure.json'
		},
		[
			{
				name: 'a nonzero exit status throws a TrackerHostCommandError naming the command',
				input: { command: 'launchctl', args, status: 1 },
				error: describeFailure(failure)
			},
			{
				name: 'a null exit status also throws a TrackerHostCommandError',
				input: { command: 'launchctl', args, status: null },
				error: describeFailure(nullFailure)
			}
		]
	);
});
