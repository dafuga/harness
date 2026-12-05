import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { withTempDir } from '../support/temporary';
import { stopTrackerSupervisor } from '../../src/services/projects-sessions/tracker-host-service-install/stopTrackerSupervisor';

const lease = vi.hoisted(() => vi.fn());
vi.mock('../../src/adapters/projects-sessions/TrackerAdapterLeaseAdapter', () => ({
	tryAcquireTrackerSqliteLease: lease
}));

const pidSuffix = '.host-supervisor.pid';
const lockSuffix = '.host-supervisor-lock.sqlite';

beforeEach(() => {
	lease.mockReset();
});

afterEach(() => {
	vi.restoreAllMocks();
});

function writePid(database: string, contents: string): void {
	writeFileSync(database + pidSuffix, contents);
}

test('stopTrackerSupervisor leaves a supervisor-free node alone', async () => {
	const release = vi.fn();
	lease.mockReturnValue(release);
	const kill = vi.spyOn(process, 'kill').mockReturnValue(true);
	await withTempDir('tracker-supervisor-stop-', (dir) => {
		const database = join(dir, 't.db');
		writePid(database, '4242');
		const result = stopTrackerSupervisor(database);
		expect(result).toBe(false);
		expect(release).toHaveBeenCalledTimes(1);
		expect(kill).not.toHaveBeenCalled();
		expect(lease).toHaveBeenCalledWith(database + lockSuffix);
	});
	recordExampleCases(
		{
			unitId: 'service.projects-sessions-tracker-host-service-install-stop-tracker-supervisor',
			symbol: 'stopTrackerSupervisor',
			state: 'not-running',
			evidence: 'examples-cases',
			file: 'not-running.json'
		},
		[
			{
				name: 'free lock releases and skips signal',
				input: { database: 't.db', pidFile: '4242', lockHeld: false },
				output: { result: false, released: 1, signalled: false, lockFile: 't.db' + lockSuffix }
			}
		]
	);
});

test('stopTrackerSupervisor signals the recorded pid under a held lock', async () => {
	lease.mockReturnValue(null);
	const kill = vi.spyOn(process, 'kill').mockReturnValue(true);
	await withTempDir('tracker-supervisor-stop-', (dir) => {
		const database = join(dir, 't.db');
		writePid(database, ' 4242\n');
		const result = stopTrackerSupervisor(database);
		expect(result).toBe(true);
		expect(kill).toHaveBeenCalledWith(4242, 'SIGTERM');
	});
	recordExampleCases(
		{
			unitId: 'service.projects-sessions-tracker-host-service-install-stop-tracker-supervisor',
			symbol: 'stopTrackerSupervisor',
			state: 'stop',
			evidence: 'examples-cases',
			file: 'stop.json'
		},
		[
			{
				name: 'held lock signals recorded pid with SIGTERM',
				input: { database: 't.db', pidFile: ' 4242\n', lockHeld: true },
				output: { result: true, signal: { pid: 4242, signal: 'SIGTERM' } }
			}
		]
	);
});

test('stopTrackerSupervisor never signals unsafe pid values', async () => {
	lease.mockReturnValue(null);
	const kill = vi.spyOn(process, 'kill').mockReturnValue(true);
	const contents = ['1', '0', '-5', 'abc', '', '12.5'];
	const results: boolean[] = [];
	await withTempDir('tracker-supervisor-stop-', (dir) => {
		const database = join(dir, 't.db');
		for (const text of contents) {
			writePid(database, text);
			results.push(stopTrackerSupervisor(database));
		}
	});
	expect(results).toEqual(contents.map(() => false));
	expect(kill).not.toHaveBeenCalled();
	recordExampleCases(
		{
			unitId: 'service.projects-sessions-tracker-host-service-install-stop-tracker-supervisor',
			symbol: 'stopTrackerSupervisor',
			state: 'bad-pid',
			evidence: 'examples-cases',
			file: 'bad-pid.json'
		},
		contents.map((text) => ({
			name: `pid file "${text}" is not signalled`,
			input: { database: 't.db', pidFile: text, lockHeld: true },
			output: { result: false, signalled: false }
		}))
	);
});
