import { mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	cosPaused,
	pauseCos,
	readCosState,
	writeCosState
} from '../../src/services/projects-sessions/tracker-cos-supervisor/cosSupervisorState';
import { createTempDirectorySync } from '../support/temporary';

const unitId = 'service.projects-sessions-tracker-cos-supervisor-cos-supervisor-state';
const symbol = 'readCosState';

/** Runs a check against a fresh temporary state directory, removed afterwards. */
function withLocation(run: (location: { stateDirectory: string; session: string }) => void) {
	const temp = createTempDirectorySync('cos-state-example-');
	try {
		run({ stateDirectory: join(temp, 'state'), session: 'cos' });
	} finally {
		rmSync(temp, { recursive: true, force: true });
	}
}

test('missing or damaged state reads as empty', () => {
	withLocation((location) => {
		const missing = readCosState(location);
		mkdirSync(location.stateDirectory, { recursive: true });
		writeFileSync(join(location.stateDirectory, 'cos.json'), '{bad');
		const damaged = readCosState(location);
		expect(missing).toEqual({ failures: 0, retryAt: 0 });
		expect(damaged).toEqual({ failures: 0, retryAt: 0 });
		recordExampleCases(
			{
				unitId,
				symbol,
				state: 'missing-damaged',
				evidence: 'examples-cases',
				file: 'missing-damaged.json'
			},
			[
				{ name: 'missing record reads empty', input: 'cos.json absent', output: missing },
				{ name: 'damaged record reads empty', input: '{bad', output: damaged }
			]
		);
	});
});

test('stored fields override defaults', () => {
	withLocation((location) => {
		mkdirSync(location.stateDirectory, { recursive: true });
		writeFileSync(join(location.stateDirectory, 'cos.json'), '{"sessionId":"s","failures":2}');
		const partial = readCosState(location);
		expect(partial).toEqual({ failures: 2, retryAt: 0, sessionId: 's' });
		recordExampleCases(
			{ unitId, symbol, state: 'partial', evidence: 'examples-cases', file: 'partial.json' },
			[
				{
					name: 'partial record keeps stored fields',
					input: '{"sessionId":"s","failures":2}',
					output: partial
				}
			]
		);
	});
});

test('writes private state that reads back', () => {
	withLocation((location) => {
		const state = { sessionId: 'a', failures: 1, retryAt: 9 };
		writeCosState(location, state);
		const file = join(location.stateDirectory, 'cos.json');
		expect(readFileSync(file, 'utf8')).toBe(JSON.stringify(state));
		expect(statSync(file).mode & 0o777).toBe(0o600);
		expect(statSync(location.stateDirectory).mode & 0o777).toBe(0o700);
		expect(readdirSync(location.stateDirectory)).toEqual(['cos.json']);
		expect(readCosState(location)).toEqual(state);
		recordExampleCases(
			{
				unitId,
				symbol: 'writeCosState',
				state: 'write',
				evidence: 'examples-cases',
				file: 'write.json'
			},
			[{ name: 'written state reads back', input: state, output: readCosState(location) }]
		);
	});
});

test('pause creates and removes a marker file', () => {
	withLocation((location) => {
		const before = cosPaused(location);
		pauseCos(location, true);
		const marker = join(location.stateDirectory, 'cos.pause');
		const during = cosPaused(location);
		expect(readFileSync(marker, 'utf8')).toBe('');
		pauseCos(location, false);
		const after = cosPaused(location);
		expect(() => pauseCos(location, false)).not.toThrow();
		expect([before, during, after]).toEqual([false, true, false]);
		recordExampleCases(
			{
				unitId,
				symbol: 'pauseCos',
				state: 'pause',
				evidence: 'examples-cases',
				file: 'pause.json'
			},
			[
				{ name: 'marker absent before pause', input: 'pauseCos not called', output: before },
				{ name: 'pause true creates marker', input: { paused: true }, output: during },
				{ name: 'pause false removes marker', input: { paused: false }, output: after }
			]
		);
	});
});
