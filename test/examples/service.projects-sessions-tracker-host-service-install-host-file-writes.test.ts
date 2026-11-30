import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	writeHostFiles,
	requireHostCommand
} from '../../src/services/projects-sessions/tracker-host-service-install/hostFileWrites';
import { TrackerHostCommandError } from '../../src/services/projects-sessions/tracker-host-service-install/TrackerHostCommandError';

const unitId = 'service.projects-sessions-tracker-host-service-install-host-file-writes';
const symbol = 'writeHostFiles';

function withTempDir(run: (dir: string) => void): void {
	const dir = mkdtempSync(join(tmpdir(), 'tracker-host-file-writes-'));
	try {
		run(dir);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

function readBack(dir: string, relativePaths: string[]) {
	return relativePaths.map((relativePath) => {
		const absolute = join(dir, relativePath);
		return {
			path: relativePath,
			content: readFileSync(absolute, 'utf8'),
			mode: (statSync(absolute).mode & 0o777).toString(8)
		};
	});
}

test('write creates missing parent folders and private files', () => {
	withTempDir((dir) => {
		writeHostFiles([
			{ path: join(dir, 'a/b/c.txt'), content: 'x' },
			{ path: join(dir, 'd.txt'), content: 'y' }
		]);
		const written = readBack(dir, ['a/b/c.txt', 'd.txt']);
		expect(written.map(({ content }) => content)).toEqual(['x', 'y']);
		expect(written.map(({ mode }) => mode)).toEqual(['600', '600']);
		recordExampleCases(
			{ unitId, symbol, state: 'write', evidence: 'examples-cases', file: 'write.json' },
			[
				{
					name: 'writes nested and top-level files with private mode',
					input: {
						files: [
							{ path: 'a/b/c.txt', content: 'x' },
							{ path: 'd.txt', content: 'y' }
						]
					},
					output: { files: written }
				},
				{ name: 'empty file list does not throw', input: { files: [] }, output: null }
			]
		);
	});
});

test('write accepts an empty file list', () => {
	expect(() => writeHostFiles([])).not.toThrow();
});

test('requireHostCommand passes a zero-status command', () => {
	const ports = {
		run: vi.fn(() => ({ status: 0 })),
		start: vi.fn()
	};
	expect(requireHostCommand(ports as never, 'cmd', ['a', 'b'])).toBeUndefined();
	expect(ports.run).toHaveBeenCalledWith('cmd', ['a', 'b']);
	expect(ports.start).not.toHaveBeenCalled();
	recordExampleCases(
		{ unitId, symbol, state: 'command-ok', evidence: 'examples-cases', file: 'command-ok.json' },
		[
			{
				name: 'zero status command returns without error',
				input: { command: 'cmd', args: ['a', 'b'] },
				output: null
			}
		]
	);
});

test('requireHostCommand throws for non-zero or null status', () => {
	const failures = [{ status: 1 }, { status: null }].map((result) => {
		const ports = { run: vi.fn(() => result), start: vi.fn() };
		let error: unknown;
		try {
			requireHostCommand(ports as never, 'cmd', ['a', 'b']);
		} catch (caught) {
			error = caught;
		}
		expect(error).toBeInstanceOf(TrackerHostCommandError);
		expect((error as Error).message).toBe('cmd a b failed');
		return {
			name: `status ${String(result.status)} throws`,
			input: { command: 'cmd', args: ['a', 'b'] },
			error: (error as Error).message
		};
	});
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'command-failed',
			evidence: 'examples-cases',
			file: 'command-failed.json'
		},
		failures
	);
});
