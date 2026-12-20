import { execFileSync } from 'node:child_process';
import { rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, test } from 'vitest';
import { tolerateReadErrors } from '../scripts/shared-checks/checkResultWait';
import { fixture } from './shared-checks.fixture';

function sqliteError(code: string, message: string) {
	return Object.assign(new Error(message), { code });
}

function failing(code: string, message: string) {
	return () => {
		throw sqliteError(code, message);
	};
}

/** Runs the real client in a fixture repository whose queue reads fail before a result arrives. */
function waitWithFailedReads(failures: number) {
	const sample = fixture();
	const client = join(sample.folder, 'flaky-client.ts');
	const source = (path: string) => JSON.stringify(resolve('scripts', path));
	writeFileSync(
		client,
		`
		import { CheckQueue } from ${source('shared-checks/checkQueue.ts')};
		import { runSharedChecks } from ${source('shared-checks.ts')};
		let reads = 0;
		CheckQueue.prototype.pending = () => [];
		CheckQueue.prototype.result = () => {
			if (++reads <= ${failures})
				throw Object.assign(new Error('disk I/O error'), { code: 'SQLITE_IOERR_READ' });
			return { status: 'passed', checks: [], batch: [], elapsedMs: 0, detail: 'reads ' + reads };
		};
		process.exitCode = await runSharedChecks(
			{ home: ${JSON.stringify(sample.home)}, note: async () => {} },
			['--commit', ${JSON.stringify(sample.first)}, '--exact', '--json']
		);
	`
	);
	try {
		return JSON.parse(
			execFileSync('bun', [client], {
				cwd: sample.repo,
				encoding: 'utf8',
				env: { ...process.env, HOME: sample.folder, TRACKER_ITEM_ID: '' },
				stdio: ['ignore', 'pipe', 'pipe']
			})
		);
	} finally {
		rmSync(sample.folder, { recursive: true, force: true });
	}
}

test('a waiting client keeps its queued request through brief disk read errors', () => {
	expect(waitWithFailedReads(2)).toMatchObject({ status: 'passed', detail: 'reads 3' });
}, 30_000);

describe('tolerateReadErrors', () => {
	const ioError = failing('SQLITE_IOERR_SHORT_READ', 'disk I/O error');

	test('reports an I/O error once it has lasted the whole limit', () => {
		let now = 0;
		const read = tolerateReadErrors(60_000, () => now);
		expect(read(ioError)).toBeUndefined();
		now = 59_999;
		expect(read(ioError)).toBeUndefined();
		now = 60_000;
		expect(() => read(ioError)).toThrow('disk I/O error');
	});

	test('starts the limit again after a successful read', () => {
		let now = 0;
		const read = tolerateReadErrors(60_000, () => now);
		read(ioError);
		now = 50_000;
		expect(read(() => 'result')).toBe('result');
		now = 70_000;
		expect(read(ioError)).toBeUndefined();
	});

	test.each([
		['SQLITE_CORRUPT', 'database disk image is malformed'],
		['SQLITE_FULL', 'database or disk is full'],
		['SQLITE_READONLY', 'attempt to write a readonly database']
	])('reports %s at once', (code, message) => {
		expect(() => tolerateReadErrors()(failing(code, message))).toThrow(message);
	});
});
