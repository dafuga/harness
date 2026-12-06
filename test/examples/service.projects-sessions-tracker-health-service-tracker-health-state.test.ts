import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
	readTrackerHealthState,
	writeTrackerHealthState
} from '../../src/services/projects-sessions/tracker-health-service/trackerHealthState';

const unitId = 'service.projects-sessions-tracker-health-service-tracker-health-state';

function withDir(run: (dir: string) => void): void {
	const dir = mkdtempSync(join(tmpdir(), 'tracker-health-state-'));
	try {
		run(dir);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

test('Reads a missing or damaged state file as empty', () => {
	withDir((dir) => {
		const missing = join(dir, 'none.json');
		const bad = join(dir, 'bad.json');
		writeFileSync(bad, 'not json');
		const fromMissing = readTrackerHealthState(missing);
		const fromBad = readTrackerHealthState(bad);
		expect(fromMissing).toEqual({ checks: {} });
		expect(fromBad).toEqual({ checks: {} });
		recordExampleCases(
			{
				unitId,
				symbol: 'readTrackerHealthState',
				state: 'missing-or-damaged-state-is-empty',
				evidence: 'examples-cases',
				file: 'missing-or-damaged-state-is-empty.json'
			},
			[
				{
					name: 'a missing state file reads as empty',
					input: { file: 'none.json' },
					output: fromMissing
				},
				{
					name: 'a non-JSON state file reads as empty',
					input: { file: 'bad.json', contents: 'not json' },
					output: fromBad
				}
			]
		);
	});
});

test('Writes the state owner-only and reads it back', () => {
	withDir((dir) => {
		const path = join(dir, 'state.json');
		const state = {
			item_id: 'abc',
			item_open: true,
			checks: { backup: { ok: false, last_alert: 10 } }
		};
		writeTrackerHealthState(path, state);
		const read = readTrackerHealthState(path);
		const mode = statSync(path).mode & 0o777;
		const entries = readdirSync(dir);
		expect(read).toEqual(state);
		expect(mode).toBe(0o600);
		expect(entries.some((name) => name.endsWith('.tmp'))).toBe(false);
		recordExampleCases(
			{
				unitId,
				symbol: 'readTrackerHealthState',
				state: 'write-then-read-round-trips',
				evidence: 'examples-cases',
				file: 'write-then-read-round-trips.json'
			},
			[
				{
					name: 'a written state reads back unchanged',
					input: { write: state, file: 'state.json' },
					output: read
				},
				{
					name: 'the written file is owner-only',
					input: { file: 'state.json' },
					output: { mode }
				},
				{
					name: 'no staged temp file remains beside the state file',
					input: { file: 'state.json' },
					output: { entries }
				}
			]
		);
	});
});

test('Defaults absent checks to an empty record', () => {
	withDir((dir) => {
		const path = join(dir, 'state.json');
		writeFileSync(path, '{"item_id":"x"}');
		const read = readTrackerHealthState(path);
		expect(read).toEqual({ item_id: 'x', checks: {} });
		recordExampleCases(
			{
				unitId,
				symbol: 'readTrackerHealthState',
				state: 'missing-checks-default-to-empty',
				evidence: 'examples-cases',
				file: 'missing-checks-default-to-empty.json'
			},
			[
				{
					name: 'a state file without checks reads with an empty checks record',
					input: { file: 'state.json', contents: '{"item_id":"x"}' },
					output: read
				}
			]
		);
	});
});
