import type * as NodeChildProcess from 'node:child_process';
import type * as NodeFs from 'node:fs';
import type * as NodeOs from 'node:os';
import { afterEach, test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { localTrackerHealthHost } from '../../src/services/projects-sessions/tracker-health-service/localTrackerHealthHost';

const mocks = vi.hoisted(() => ({
	statfsSync: vi.fn(),
	readFileSync: vi.fn(),
	cpus: vi.fn(),
	loadavg: vi.fn(),
	execFileSync: vi.fn()
}));

vi.mock('node:fs', async (original) => {
	const real = await original<typeof NodeFs>();
	mocks.statfsSync.mockImplementation(real.statfsSync);
	mocks.readFileSync.mockImplementation(real.readFileSync);
	return { ...real, statfsSync: mocks.statfsSync, readFileSync: mocks.readFileSync };
});

vi.mock('node:os', async (original) => {
	const real = await original<typeof NodeOs>();
	mocks.cpus.mockImplementation(real.cpus);
	mocks.loadavg.mockImplementation(real.loadavg);
	return { ...real, cpus: mocks.cpus, loadavg: mocks.loadavg };
});

vi.mock('node:child_process', async (original) => {
	const real = await original<typeof NodeChildProcess>();
	mocks.execFileSync.mockImplementation(real.execFileSync);
	return { ...real, execFileSync: mocks.execFileSync };
});

const unitId = 'service.projects-sessions-tracker-health-service-local-tracker-health-host';
const symbol = 'localTrackerHealthHost';
const evidence = 'examples-cases';
const meminfo = 'MemTotal: 1 kB\nMemAvailable:    2048 kB\n';
const realPlatform = Object.getOwnPropertyDescriptor(process, 'platform');

function withPlatform<T>(platform: string, run: () => T): T {
	Object.defineProperty(process, 'platform', { value: platform });
	try {
		return run();
	} finally {
		if (realPlatform) Object.defineProperty(process, 'platform', realPlatform);
	}
}

afterEach(() => {
	vi.clearAllMocks();
});

test('reports free disk, 15-minute load and cores', () => {
	mocks.cpus.mockReturnValueOnce([{}, {}]);
	const host = localTrackerHealthHost();
	mocks.statfsSync.mockReturnValueOnce({ bavail: 10, bsize: 4096 });
	expect(host.freeDiskBytes('/p')).toBe(40960);
	expect(mocks.statfsSync).toHaveBeenCalledWith('/p');
	mocks.loadavg.mockReturnValueOnce([1, 2, 3]);
	expect(host.load15()).toBe(3);
	expect(host.cores).toBe(2);
	mocks.cpus.mockReturnValueOnce([]);
	expect(localTrackerHealthHost().cores).toBe(1);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'disk-load',
			evidence,
			file: 'disk-load.json'
		},
		[
			{
				name: 'free disk is bavail times bsize',
				input: { path: '/p', bavail: 10, bsize: 4096 },
				output: 40960
			},
			{ name: 'load15 is the third load average', input: [1, 2, 3], output: 3 },
			{ name: 'cores count the cpus', input: [{}, {}], output: 2 },
			{ name: 'cores fall back to one without cpus', input: [], output: 1 }
		]
	);
});

test('reads available memory on Linux only', () => {
	mocks.cpus.mockReturnValue([{}]);
	const host = localTrackerHealthHost();
	const linux = withPlatform('linux', () => {
		mocks.readFileSync.mockReturnValueOnce(meminfo);
		return host.availableMemoryMb();
	});
	expect(linux).toBe(2);
	expect(mocks.readFileSync).toHaveBeenCalledWith('/proc/meminfo', 'utf8');
	const withoutAvailable = withPlatform('linux', () => {
		mocks.readFileSync.mockReturnValueOnce('MemTotal: 1 kB\n');
		return host.availableMemoryMb();
	});
	expect(withoutAvailable).toBeNull();
	mocks.readFileSync.mockClear();
	const darwin = withPlatform('darwin', () => host.availableMemoryMb());
	expect(darwin).toBeNull();
	expect(mocks.readFileSync).not.toHaveBeenCalled();
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'linux-memory',
			evidence,
			file: 'linux-memory.json'
		},
		[
			{ name: 'linux reads MemAvailable in MB', input: { platform: 'linux' }, output: 2 },
			{
				name: 'linux without MemAvailable is null',
				input: { platform: 'linux', meminfo: 'MemTotal: 1 kB\n' },
				output: null
			},
			{ name: 'darwin is null and skips reading', input: { platform: 'darwin' }, output: null }
		]
	);
});

test('lists processes through ps', () => {
	mocks.cpus.mockReturnValueOnce([{}]);
	const host = localTrackerHealthHost();
	mocks.execFileSync.mockReturnValueOnce('  7 01:02:03 /bin/x\n');
	expect(host.processes()).toEqual([{ pid: 7, ageMinutes: 62, command: '/bin/x ' }]);
	expect(mocks.execFileSync).toHaveBeenCalledWith('ps', ['-axww', '-o', 'pid=,etime=,command='], {
		encoding: 'utf8',
		maxBuffer: 16777216,
		timeout: 10000
	});
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'processes',
			evidence,
			file: 'processes.json'
		},
		[
			{
				name: 'ps rows parse to pid, age and command',
				input: '  7 01:02:03 /bin/x\n',
				output: [{ pid: 7, ageMinutes: 62, command: '/bin/x ' }]
			}
		]
	);
});
