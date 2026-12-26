import { describe, expect, test } from 'vitest';
import { tolerateReadErrors } from '../scripts/shared-checks/checkResultWait';

function sqliteError(code: string, message: string) {
	return Object.assign(new Error(message), { code });
}

function failing(code: string, message: string) {
	return () => {
		throw sqliteError(code, message);
	};
}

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
