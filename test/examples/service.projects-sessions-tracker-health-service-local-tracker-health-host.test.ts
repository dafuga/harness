import * as childProcess from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import { afterEach, test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { localTrackerHealthHost } from '../../src/services/projects-sessions/tracker-health-service/localTrackerHealthHost';

vi.mock('node:fs', { spy: true });
vi.mock('node:os', { spy: true });
vi.mock('node:child_process', { spy: true });

const unitId = 'service.projects-sessions-tracker-health-service-local-tracker-health-host';
const symbol = 'localTrackerHealthHost';

afterEach(() => {
	vi.restoreAllMocks();
});

function withPlatform<T>(platform: string, run: () => T): T {
	const original = Object.getOwnPropertyDescriptor(process, 'platform');
	Object.defineProperty(process, 'platform', { value: platform });
	try {
		return run();
	} finally {
		if (original) Object.defineProperty(process, 'platform', original);
	}
}

test('Reports free disk, 15-minute load and cores', () => {
	const statfs = vi.spyOn(fs, 'statfsSync').mockReturnValue({ bavail: 10, bsize: 4096 } as never);
	vi.spyOn(os, 'loadavg').mockReturnValue([1, 2, 3]);
	vi.spyOn(os, 'cpus').mockReturnValue([{}, {}] as never);
	const host = localTrackerHealthHost();
	const freeDisk = host.freeDiskBytes('/p');
	const load15 = host.load15();
	const cores = host.cores;
	expect(freeDisk).toBe(40960);
	expect(statfs).toHaveBeenCalledWith('/p');
	expect(load15).toBe(3);
	expect(cores).toBe(2);
	vi.mocked(os.cpus).mockReturnValue([] as never);
	const coresWithoutCpus = localTrackerHealthHost().cores;
	expect(coresWithoutCpus).toBe(1);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'disk-load',
			evidence: 'examples-cases',
			file: 'disk-load.json'
		},
		[
			{
				name: 'free disk is available blocks times block size',
				input: { path: '/p', bavail: 10, bsize: 4096 },
				output: freeDisk
			},
			{
				name: 'load15 is the third load average value',
				input: { loadavg: [1, 2, 3] },
				output: load15
			},
			{ name: 'two CPUs report two cores', input: { cpus: 2 }, output: cores },
			{
				name: 'an empty CPU list reports one core',
				input: { cpus: 0 },
				output: coresWithoutCpus
			}
		]
	);
});

test('Reads available memory on Linux only', () => {
	vi.spyOn(os, 'cpus').mockReturnValue([{}] as never);
	const meminfo = 'MemTotal: 1 kB\nMemAvailable:    2048 kB\n';
	const readFile = vi.spyOn(fs, 'readFileSync').mockReturnValue(meminfo);
	const host = localTrackerHealthHost();
	const linuxMb = withPlatform('linux', () => host.availableMemoryMb());
	expect(linuxMb).toBe(2);
	expect(readFile).toHaveBeenCalledWith('/proc/meminfo', 'utf8');
	readFile.mockReturnValue('MemTotal: 1 kB\n');
	const withoutAvailable = withPlatform('linux', () => host.availableMemoryMb());
	expect(withoutAvailable).toBeNull();
	readFile.mockClear();
	const darwinMb = withPlatform('darwin', () => host.availableMemoryMb());
	expect(darwinMb).toBeNull();
	expect(readFile).not.toHaveBeenCalled();
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'linux-memory',
			evidence: 'examples-cases',
			file: 'linux-memory.json'
		},
		[
			{
				name: 'MemAvailable on Linux converts kB to MB',
				input: { platform: 'linux', meminfo },
				output: linuxMb
			},
			{
				name: 'Linux meminfo without MemAvailable reads as null',
				input: { platform: 'linux', meminfo: 'MemTotal: 1 kB\n' },
				output: withoutAvailable
			},
			{
				name: 'macOS is not judged and never reads meminfo',
				input: { platform: 'darwin', meminfo },
				output: darwinMb
			}
		]
	);
});

test('Lists processes through ps', () => {
	vi.spyOn(os, 'cpus').mockReturnValue([{}] as never);
	const psOutput = '  7 01:02:03 /bin/x\n';
	const exec = vi.spyOn(childProcess, 'execFileSync').mockReturnValue(psOutput);
	const host = localTrackerHealthHost();
	const processes = host.processes();
	expect(processes).toEqual([{ pid: 7, ageMinutes: 62, command: '/bin/x ' }]);
	const options = {
		encoding: 'utf8',
		maxBuffer: 16777216,
		timeout: 10000
	};
	const args = ['-axww', '-o', 'pid=,etime=,command='];
	expect(exec).toHaveBeenCalledWith('ps', args, options);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'processes',
			evidence: 'examples-cases',
			file: 'processes.json'
		},
		[
			{
				name: 'ps rows become pid, age in minutes and command',
				input: { command: 'ps', args, options, stdout: psOutput },
				output: processes
			}
		]
	);
});
