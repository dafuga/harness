import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	requireHostCommand,
	writeHostFiles
} from '../../src/services/projects-sessions/tracker-host-service-install/hostFileWrites';
import { TrackerHostCommandError } from '../../src/services/projects-sessions/tracker-host-service-install/TrackerHostCommandError';

const unitId = 'service.projects-sessions-tracker-host-service-install-host-file-writes';

function record(
	symbol: string,
	state: string,
	cases: Parameters<typeof recordExampleCases>[1]
): void {
	recordExampleCases(
		{ unitId, symbol, state, evidence: 'examples-cases', file: `${state}.json` },
		cases
	);
}

function makePorts(status: number | null) {
	return { run: vi.fn(() => ({ status })), start: vi.fn() } as never;
}

test('write creates missing parents and writes private files', () => {
	const dir = mkdtempSync(join(tmpdir(), 'host-file-writes-'));
	try {
		const first = join(dir, 'a/b/c.txt');
		const second = join(dir, 'd.txt');
		writeHostFiles([
			{ path: first, content: 'x' },
			{ path: second, content: 'y' }
		]);
		expect(readFileSync(first, 'utf8')).toBe('x');
		expect(readFileSync(second, 'utf8')).toBe('y');
		expect(statSync(first).mode & 0o777).toBe(0o600);
		expect(statSync(second).mode & 0o777).toBe(0o600);
		expect(() => writeHostFiles([])).not.toThrow();
		record('writeHostFiles', 'write', [
			{
				name: 'writes two files with private mode',
				input: ['a/b/c.txt', 'd.txt'],
				output: { 'a/b/c.txt': 'x', 'd.txt': 'y' }
			},
			{ name: 'empty list does not throw', input: [], output: null }
		]);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test('command-ok passes a zero status command', () => {
	const ports = makePorts(0);
	expect(requireHostCommand(ports, 'cmd', ['a', 'b'])).toBeUndefined();
	const run = (ports as unknown as { run: ReturnType<typeof vi.fn> }).run;
	expect(run).toHaveBeenCalledWith('cmd', ['a', 'b']);
	expect((ports as unknown as { start: ReturnType<typeof vi.fn> }).start).not.toHaveBeenCalled();
	record('requireHostCommand', 'command-ok', [
		{ name: 'zero status passes', input: ['cmd', ['a', 'b']], output: null }
	]);
});

test('command-failed throws for non-zero or null status', () => {
	const failures = [1, null].map((status) => {
		let error: unknown;
		try {
			requireHostCommand(makePorts(status), 'cmd', ['a', 'b']);
		} catch (caught) {
			error = caught;
		}
		expect(error).toBeInstanceOf(TrackerHostCommandError);
		expect((error as Error).message).toBe('cmd a b failed');
		return {
			name: `status ${String(status)} throws`,
			input: ['cmd', ['a', 'b']],
			error: (error as Error).message
		};
	});
	record('requireHostCommand', 'command-failed', failures);
});
