import {
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	statSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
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
import type { CosStateLocation } from '../../src/services/projects-sessions/tracker-cos-supervisor/cosSupervisorState.types';

const unitId = 'service.projects-sessions-tracker-cos-supervisor-cos-supervisor-state';
const symbol = 'readCosState';

/** Runs a case against a fresh temporary state directory that is always removed afterwards. */
function withStateLocation(run: (location: CosStateLocation) => void): void {
	const root = mkdtempSync(join(tmpdir(), 'cos-state-example-'));
	try {
		run({ stateDirectory: join(root, 'state'), session: 'cos' });
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
}

test('missing or damaged state reads as empty', () => {
	withStateLocation((location) => {
		const missing = readCosState(location);
		mkdirSync(location.stateDirectory, { recursive: true, mode: 0o700 });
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
				{ name: 'missing state file reads as empty', input: { file: null }, output: missing },
				{ name: 'damaged state file reads as empty', input: { file: '{bad' }, output: damaged }
			]
		);
	});
});

test('stored fields override defaults', () => {
	withStateLocation((location) => {
		mkdirSync(location.stateDirectory, { recursive: true, mode: 0o700 });
		const stored = '{"sessionId":"s","failures":2}';
		writeFileSync(join(location.stateDirectory, 'cos.json'), stored);
		const state = readCosState(location);
		expect(state).toEqual({ failures: 2, retryAt: 0, sessionId: 's' });
		recordExampleCases(
			{
				unitId,
				symbol,
				state: 'partial',
				evidence: 'examples-cases',
				file: 'partial.json'
			},
			[
				{
					name: 'partial stored record keeps its fields and defaults the rest',
					input: { file: stored },
					output: state
				}
			]
		);
	});
});

test('writes private state that reads back', () => {
	withStateLocation((location) => {
		const state = { sessionId: 'a', failures: 1, retryAt: 9 };
		writeCosState(location, state);
		const file = join(location.stateDirectory, 'cos.json');
		const text = readFileSync(file, 'utf8');
		const fileMode = statSync(file).mode & 0o777;
		const directoryMode = statSync(location.stateDirectory).mode & 0o777;
		const entries = readdirSync(location.stateDirectory);
		const readBack = readCosState(location);
		expect(text).toBe(JSON.stringify(state));
		expect(fileMode).toBe(0o600);
		expect(directoryMode).toBe(0o700);
		expect(entries).toEqual(['cos.json']);
		expect(readBack).toEqual(state);
		recordExampleCases(
			{
				unitId,
				symbol,
				state: 'write',
				evidence: 'examples-cases',
				file: 'write.json'
			},
			[
				{
					name: 'written state reads back with private modes and no temporary files',
					input: { write: state },
					output: { text, fileMode, directoryMode, entries, readBack }
				}
			]
		);
	});
});

test('pause creates and removes a marker file', () => {
	withStateLocation((location) => {
		const before = cosPaused(location);
		pauseCos(location, true);
		const paused = cosPaused(location);
		const markerText = readFileSync(join(location.stateDirectory, 'cos.pause'), 'utf8');
		pauseCos(location, false);
		const resumed = cosPaused(location);
		expect(() => pauseCos(location, false)).not.toThrow();
		expect(before).toBe(false);
		expect(paused).toBe(true);
		expect(markerText).toBe('');
		expect(resumed).toBe(false);
		recordExampleCases(
			{
				unitId,
				symbol,
				state: 'pause',
				evidence: 'examples-cases',
				file: 'pause.json'
			},
			[
				{ name: 'no marker means not paused', input: { paused: false }, output: before },
				{
					name: 'pause true creates an empty marker',
					input: { paused: true },
					output: { paused, markerText }
				},
				{ name: 'pause false removes the marker', input: { paused: false }, output: resumed },
				{ name: 'repeated resume does not throw', input: { paused: false }, output: null }
			]
		);
	});
});
