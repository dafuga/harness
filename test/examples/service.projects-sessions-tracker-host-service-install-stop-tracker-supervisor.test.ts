import { afterEach, beforeEach, test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { stopTrackerSupervisor } from '../../src/services/projects-sessions/tracker-host-service-install/stopTrackerSupervisor';
import { createTempDirectorySync } from '../support/temporary';

const lease = vi.hoisted(() => vi.fn());

vi.mock('../../src/adapters/projects-sessions/TrackerAdapterLeaseAdapter', () => ({
	tryAcquireTrackerSqliteLease: lease
}));

const SYMBOL = 'stopTrackerSupervisor';
const UNIT_ID = 'service.projects-sessions-tracker-host-service-install-stop-tracker-supervisor';

let directories: string[] = [];

/** Creates a temp database path and writes the supervisor pid file beside it when contents are given. */
function makeDatabase(pidContents?: string) {
	const dir = createTempDirectorySync('stop-tracker-supervisor-');
	directories.push(dir);
	const database = join(dir, 't.db');
	if (pidContents !== undefined) {
		writeFileSync(database + '.host-supervisor.pid', pidContents);
	}
	return { database, pidFile: database + '.host-supervisor.pid' };
}

beforeEach(() => {
	lease.mockReset();
	directories = [];
	vi.spyOn(process, 'kill').mockReturnValue(true);
});

afterEach(() => {
	vi.restoreAllMocks();
	for (const dir of directories) rmSync(dir, { recursive: true, force: true });
});

test('a free lock means no supervisor to stop', () => {
	const release = vi.fn();
	lease.mockReturnValue(release);
	const { database } = makeDatabase('4242');

	const stopped = stopTrackerSupervisor(database);

	expect(stopped).toBe(false);
	expect(release).toHaveBeenCalledTimes(1);
	expect(process.kill).not.toHaveBeenCalled();
	expect(lease).toHaveBeenCalledWith(database + '.host-supervisor-lock.sqlite');
	recordExampleCases(
		{
			unitId: UNIT_ID,
			symbol: SYMBOL,
			state: 'not-running',
			evidence: 'examples-cases',
			file: 'not-running.json'
		},
		[{ name: 'free lock with pid 4242 returns false', input: { database }, output: false }]
	);
});

test('a held lock signals the recorded pid', () => {
	lease.mockReturnValue(null);
	const { database } = makeDatabase(' 4242\n');

	const stopped = stopTrackerSupervisor(database);

	expect(stopped).toBe(true);
	expect(process.kill).toHaveBeenCalledWith(4242, 'SIGTERM');
	recordExampleCases(
		{
			unitId: UNIT_ID,
			symbol: SYMBOL,
			state: 'stop',
			evidence: 'examples-cases',
			file: 'stop.json'
		},
		[
			{
				name: 'held lock with pid 4242 signals SIGTERM and returns true',
				input: { database },
				output: true
			}
		]
	);
});

const UNSAFE_PIDS = ['1', '0', '-5', 'abc', '', '12.5'];

test('unsafe pid values are never signalled', () => {
	lease.mockReturnValue(null);
	const cases = UNSAFE_PIDS.map((contents) => {
		const { database } = makeDatabase(contents);
		const stopped = stopTrackerSupervisor(database);
		expect(stopped).toBe(false);
		return {
			name: `pid file ${JSON.stringify(contents)} is not signalled`,
			input: { database },
			output: false
		};
	});

	expect(process.kill).not.toHaveBeenCalled();
	recordExampleCases(
		{
			unitId: UNIT_ID,
			symbol: SYMBOL,
			state: 'bad-pid',
			evidence: 'examples-cases',
			file: 'bad-pid.json'
		},
		cases
	);
});
