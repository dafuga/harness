import { test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { trackerHealthHostChecks } from '../../src/services/projects-sessions/tracker-health-service/trackerHealthHostChecks';
import type { TrackerHealthHost } from '../../src/services/projects-sessions/TrackerHealthService.types';
import type { TrackerNodeConfig } from '../../src/services/projects-sessions/tracker-node-service/trackerNodeConfig.types';
import type { TrackerHealthApiResult } from '../../src/services/projects-sessions/tracker-health-service/trackerHealthApi.types';

const node = {
	configPath: '/etc/tracker.json',
	config: { database: '/var/tracker/tracker.sqlite' } as TrackerNodeConfig
};
const api: TrackerHealthApiResult = {
	check: { name: 'api', ok: true, severity: 'fail', detail: 'ok' },
	status: { pid: 100 }
};
function host(over: Partial<TrackerHealthHost> = {}): TrackerHealthHost {
	return {
		freeDiskBytes: vi.fn(() => 20e9),
		availableMemoryMb: vi.fn(() => 4096),
		load15: vi.fn(() => 1.5),
		cores: 4,
		processes: vi.fn(() => []),
		...over
	};
}
function record(state: string, cases: { name: string; input: unknown; output: unknown }[]) {
	recordExampleCases(
		{
			unitId: 'service.projects-sessions-tracker-health-service-tracker-health-host-checks',
			symbol: 'trackerHealthHostChecks',
			state,
			evidence: 'examples-cases',
			file: `${state}.json`
		},
		cases
	);
}
function check(result: ReturnType<typeof trackerHealthHostChecks>, name: string) {
	return result.find((item) => item.name === name);
}
function stray(ok: boolean, detail: string) {
	return { name: 'stray_services', ok, severity: 'fail', detail };
}

test('Returns four passing checks in a fixed order for a healthy host', () => {
	const fixture = host();
	const result = trackerHealthHostChecks(fixture, node, api);
	expect(result).toEqual([
		{ name: 'stray_services', ok: true, severity: 'fail', detail: 'none' },
		{ name: 'disk', ok: true, severity: 'fail', detail: '20.0 GB free for the database' },
		{ name: 'memory', ok: true, severity: 'fail', detail: '4096 MB available' },
		{ name: 'load', ok: true, severity: 'fail', detail: 'load(15) 1.50 on 4 cores' }
	]);
	expect(fixture.freeDiskBytes).toHaveBeenCalledTimes(1);
	expect(fixture.freeDiskBytes).toHaveBeenCalledWith('/var/tracker');
	record('healthy-host-passes-every-check', [
		{ name: 'healthy host', input: { node, api }, output: result }
	]);
});
test('Fails the disk check below 5 GB free and passes at exactly 5 GB', () => {
	const values = [4.9e9, 5e9, 0].map((bytes) => {
		const result = trackerHealthHostChecks(host({ freeDiskBytes: vi.fn(() => bytes) }), node, api);
		return { bytes, result, disk: check(result, 'disk') };
	});
	expect(values.map(({ disk }) => disk)).toEqual([
		{ name: 'disk', ok: false, severity: 'fail', detail: '4.9 GB free for the database' },
		{ name: 'disk', ok: true, severity: 'fail', detail: '5.0 GB free for the database' },
		{ name: 'disk', ok: false, severity: 'fail', detail: '0.0 GB free for the database' }
	]);
	record(
		'disk-check-needs-five-gigabytes',
		values.map(({ bytes, result }) => ({
			name: `${bytes} free bytes`,
			input: { freeDiskBytes: bytes, node, api },
			output: result
		}))
	);
});
test('Omits the memory check when memory is unknown and fails below 1024 MB', () => {
	const values = [null, 512, 1024, 1023.6].map((memory) => {
		const result = trackerHealthHostChecks(
			host({ availableMemoryMb: vi.fn(() => memory) }),
			node,
			api
		);
		return { memory, result, memoryCheck: check(result, 'memory') };
	});
	expect(values[0].result.map(({ name }) => name)).toEqual(['stray_services', 'disk', 'load']);
	expect(values.slice(1).map(({ memoryCheck }) => memoryCheck)).toEqual([
		{ name: 'memory', ok: false, severity: 'fail', detail: '512 MB available' },
		{ name: 'memory', ok: true, severity: 'fail', detail: '1024 MB available' },
		{ name: 'memory', ok: false, severity: 'fail', detail: '1024 MB available' }
	]);
	record(
		'memory-check-is-skipped-when-unknown-and-needs-1024-mb',
		values.map(({ memory, result }) => ({
			name: `available memory ${memory}`,
			input: { availableMemoryMb: memory, node, api },
			output: result
		}))
	);
});
test('Fails when the 15-minute load reaches two per core', () => {
	const values = [3.99, 4].map((load15) => {
		const result = trackerHealthHostChecks(
			host({ cores: 2, load15: vi.fn(() => load15) }),
			node,
			api
		);
		return { load15, result, load: check(result, 'load') };
	});
	expect(values.map(({ load }) => load)).toEqual([
		{ name: 'load', ok: true, severity: 'fail', detail: 'load(15) 3.99 on 2 cores' },
		{ name: 'load', ok: false, severity: 'fail', detail: 'load(15) 4.00 on 2 cores' }
	]);
	record(
		'load-check-allows-two-per-core',
		values.map(({ load15, result }) => ({
			name: `load ${load15}`,
			input: { load15, cores: 2, node, api },
			output: result
		}))
	);
});
test('Flags another long-lived tracker serve process on the same config', () => {
	const other = {
		pid: 200,
		ageMinutes: 120.4,
		command: 'harness tracker serve --config /etc/tracker.json x'
	};
	const processes = [
		{ pid: 100, ageMinutes: 500, command: 'harness tracker serve --config /etc/tracker.json x' },
		other,
		{ pid: 300, ageMinutes: 30, command: 'harness tracker serve --config /etc/tracker.json x' },
		{ pid: 400, ageMinutes: 500, command: 'harness tracker serve --config /etc/other.json x' },
		{ pid: 500, ageMinutes: 500, command: 'node unrelated.js' }
	];
	const hostFixture = host({ processes: vi.fn(() => processes) });
	const found = trackerHealthHostChecks(hostFixture, node, api);
	const exactBoundary = trackerHealthHostChecks(
		host({ processes: vi.fn(() => [{ ...other, ageMinutes: 60 }]) }),
		node,
		api
	);
	const noLivePid = trackerHealthHostChecks(host({ processes: vi.fn(() => processes) }), node, {
		...api,
		status: undefined
	});
	const twoStrays = trackerHealthHostChecks(
		host({ processes: vi.fn(() => [other, { ...other, pid: 201, ageMinutes: 61 }]) }),
		node,
		api
	);
	expect(
		[found, exactBoundary, noLivePid, twoStrays].map((result) => check(result, 'stray_services'))
	).toEqual([
		stray(false, 'extra Tracker service running: pid 200 (120 min)'),
		stray(true, 'none'),
		stray(true, 'none'),
		stray(false, 'extra Tracker service running: pid 200 (120 min), pid 201 (61 min)')
	]);
	record(
		'stray-service-detection',
		[found, exactBoundary, noLivePid, twoStrays].map((output, index) => ({
			name: `process case ${String(index + 1)}`,
			input: { processes, livePid: index === 2 ? undefined : 100, node },
			output
		}))
	);
});
test('Reports an info check and still runs the other checks when ps is unavailable', () => {
	const result = trackerHealthHostChecks(
		host({
			processes: vi.fn(() => {
				throw new Error('spawn ps ENOENT');
			})
		}),
		node,
		api
	);
	expect(result[0]).toEqual({
		name: 'stray_services',
		ok: false,
		severity: 'info',
		detail: 'cannot list processes (is ps installed?), so extra services are not checked'
	});
	expect(result.slice(1).map(({ name, severity }) => [name, severity])).toEqual([
		['disk', 'fail'],
		['memory', 'fail'],
		['load', 'fail']
	]);
	record('unlistable-processes-gives-an-informational-check', [
		{
			name: 'ps unavailable',
			input: { processes: 'throws spawn ps ENOENT', node, api },
			output: result
		}
	]);
});
test('Includes headless_image check when the host reports a headless runner VM', () => {
	const missing = trackerHealthHostChecks(
		host({
			headlessImage: vi.fn(() => ({ ok: false, detail: 'tracker-headless:local missing in VM' }))
		}),
		node,
		api
	);
	const ready = trackerHealthHostChecks(
		host({
			headlessImage: vi.fn(() => ({ ok: true, detail: 'tracker-headless:local ready in VM' }))
		}),
		node,
		api
	);
	expect(check(missing, 'headless_image')).toEqual({
		name: 'headless_image',
		ok: false,
		severity: 'fail',
		detail: 'tracker-headless:local missing in VM'
	});
	expect(check(ready, 'headless_image')).toEqual({
		name: 'headless_image',
		ok: true,
		severity: 'fail',
		detail: 'tracker-headless:local ready in VM'
	});
});
