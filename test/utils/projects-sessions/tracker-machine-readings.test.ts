import { expect, test } from 'vitest';
import {
	parseTrackerMeminfo,
	parseTrackerMemoryPressure,
	parseTrackerPressureFree,
	parseTrackerSwapUsage,
	parseTrackerVmStat
} from '../../../src/adapters/projects-sessions/tracker-machine-sampler-adapter/trackerMemoryParsers';
import {
	groupTrackerProcesses,
	groupTrackerSystemProcesses,
	parseTrackerProcesses
} from '../../../src/utils/projects-sessions/groupTrackerProcesses';
import { TrackerMachineSamplerAdapter } from '../../../src/adapters/projects-sessions/TrackerMachineSamplerAdapter';
import { trackerResourceSample } from '../../../src/repositories/projects-sessions/tracker-machine-repository/trackerResourceSample';

test('reads Linux and macOS memory, swap and pressure', () => {
	expect(
		parseTrackerMeminfo(
			'MemTotal: 1000 kB\nMemFree: 100 kB\nMemAvailable: 400 kB\nSwapTotal: 50 kB\nSwapFree: 20 kB\n'
		)
	).toEqual({ total: 1_024_000, available: 409_600, swapTotal: 51_200, swapUsed: 30_720 });
	const vm = [
		'Mach Virtual Memory Statistics: (page size of 16384 bytes)',
		'Pages free:                 10.',
		'Pages inactive:             20.',
		'Pages speculative:           5.',
		'Pages wired down:          900.'
	].join('\n');
	expect(parseTrackerVmStat(vm)).toBe(35 * 16_384);
	expect(parseTrackerSwapUsage('total = 2.00G  used = 512.50M  free = 1.50G')).toEqual({
		swapTotal: 2 * 1024 ** 3,
		swapUsed: 512.5 * 1024 ** 2
	});
	expect(['1', '2', '4', ''].map(parseTrackerMemoryPressure)).toEqual([
		'normal',
		'warn',
		'critical',
		undefined
	]);
	expect(parseTrackerPressureFree('System-wide memory free percentage: 42%')).toBe(42);
});

test('groups agent sessions without keeping any command line', () => {
	const rows = parseTrackerProcesses(
		[
			'10 1 1024 1.0 -zsh',
			'11 10 2048 5.5 /Users/x/Library/Application Support/bin/claude',
			'12 11 1024 90.0 node',
			'20 1 4096 50,0 node',
			'30 1 512 1.0 node'
		].join('\n')
	);
	const args = new Map([
		[12, 'node node_modules/.bin/vitest run --token=fixture-secret'],
		[20, 'node node_modules/.bin/vitest run'],
		[30, 'node server.js']
	]);
	const groups = groupTrackerProcesses(rows, args, new Map([[10, 'auto-abc123-r4']]));
	expect(groups).toEqual([
		{
			kind: 'claude',
			pid: 11,
			label: 'claude in tmux:auto-abc123-r4',
			procs: 2,
			cpu: 95.5,
			rss_mb: 3
		},
		{ kind: 'test-runner', pid: 20, label: 'test-runner pid 20', procs: 1, cpu: 50, rss_mb: 4 }
	]);
	expect(JSON.stringify(groups)).not.toContain('fixture-secret');
});

test('a sample of this computer passes the fleet schema', async () => {
	const sample = await new TrackerMachineSamplerAdapter('fixture-node').sample(Date.now());
	expect(trackerResourceSample.parse(sample)).toEqual(sample);
	expect(sample.ram.total_mb).toBeGreaterThan(0);
	expect(sample.disks.length).toBeGreaterThan(0);
}, 30_000);

test('counts Claude Code launched from its versioned install path', () => {
	const path = '/Users/x/.local/share/claude/versions/2.1.332';
	const rows = parseTrackerProcesses(
		[`40 1 1024 2.0 ${path}`, '41 1 1024 1.0 2.1.332', '42 1 1024 1.0 9.9.9'].join('\n')
	);
	const args = new Map([
		[40, `${path} --model fixture`],
		[41, `${path} --model fixture`],
		[42, '/opt/other/9.9.9']
	]);
	expect(groupTrackerProcesses(rows, args, new Map()).map(({ kind, pid }) => [kind, pid])).toEqual([
		['claude', 40],
		['claude', 41]
	]);
});

test('groups iOS Simulator, orphaned Harness helpers, Ollama and Chrome without leaking command lines', () => {
	const rows = parseTrackerProcesses(
		[
			'100 1 204800 40.0 launchd_sim',
			'101 100 102400 20.0 SpringBoard',
			'200 1 51200 35.0 node',
			'201 200 25600 15.0 node',
			'300 1 1048576 12.0 ollama_llama_server',
			'400 1 524288 8.0 Google Chrome Helper'
		].join('\n')
	);
	const args = new Map([
		[100, '/Library/Developer/CoreSimulator/Volumes/iOS/launchd_sim --secret=sim'],
		[200, 'node /tmp/harness-services-abc123/helper.js --token=secret-helper'],
		[300, '/usr/local/bin/ollama runner --model qwen3:8b'],
		[400, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome Helper']
	]);
	const groups = groupTrackerSystemProcesses(rows, args, []);
	expect(groups).toEqual([
		{ pid: 100, label: 'iOS Simulator', procs: 2, cpu: 60, rss_mb: 300 },
		{ pid: 200, label: 'Orphaned Harness test helpers', procs: 2, cpu: 50, rss_mb: 75 },
		{ pid: 300, label: 'Ollama', procs: 1, cpu: 12, rss_mb: 1024 },
		{ pid: 400, label: 'Google Chrome', procs: 1, cpu: 8, rss_mb: 512 }
	]);
	expect(JSON.stringify(groups)).not.toContain('secret-helper');
});
