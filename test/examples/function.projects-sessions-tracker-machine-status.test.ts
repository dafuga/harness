import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	trackerActualUtilization,
	trackerMacReportedRamSlots,
	trackerMacRole,
	trackerMacSessionRamSlots,
	trackerMachineRole,
	trackerMachineStatus,
	trackerSessionOverload
} from '../../src/utils/projects-sessions/trackerMachineStatus';

const unitId = 'function.projects-sessions-tracker-machine-status';
const now = Date.parse('2026-07-01T12:00:00.000Z');

function sample(overrides: Record<string, unknown> = {}) {
	return {
		at: '2026-07-01T11:59:00.000Z',
		cores: 8,
		load: [1, 2, 1],
		cpu_busy_pct: 10,
		ram: { available_pct: 50, available_mb: 8192, total_mb: 16384 },
		swap: { used_mb: 100 },
		disks: [],
		...overrides
	} as never;
}

type Cases = Parameters<typeof recordExampleCases>[1];

function record(state: string, symbol: string, cases: Cases) {
	recordExampleCases(
		{ unitId, symbol, state, evidence: 'examples-cases', file: `${state}.json` },
		cases
	);
}

test('A fresh healthy sample is ok', () => {
	const input = sample();
	const output = trackerMachineStatus(input, [], now);
	expect(output).toEqual({ status: 'ok', reasons: [], age_s: 60 });
	record('healthy-is-ok', 'trackerMachineStatus', [
		{ name: 'fresh healthy sample', input: { latest: input, recent: [], now }, output }
	]);
});

test('No sample or a sample over five minutes old means offline', () => {
	const stale = sample({ at: '2026-07-01T11:50:00.000Z', disks: [] });
	const staleOutput = trackerMachineStatus(stale, [], now);
	const neverOutput = trackerMachineStatus(null, [], now);
	const edgeOutput = trackerMachineStatus(sample({ at: '2026-07-01T11:55:00.000Z' }), [], now);
	expect(staleOutput).toEqual({ status: 'offline', reasons: ['no sample for 10 min'], age_s: 600 });
	expect(neverOutput).toEqual({
		status: 'offline',
		reasons: ['never reported a sample'],
		age_s: null
	});
	expect(edgeOutput.status).toBe('ok');
	record('offline-cases', 'trackerMachineStatus', [
		{ name: 'sample 10 minutes old', input: { latest: stale, now }, output: staleOutput },
		{ name: 'no sample ever', input: { latest: null, now }, output: neverOutput },
		{
			name: 'sample exactly five minutes old',
			input: { at: '2026-07-01T11:55:00.000Z', now },
			output: edgeOutput
		}
	]);
});

test('The five-minute load decides busy and overloaded', () => {
	const overloadedOutput = trackerMachineStatus(sample({ load: [0, 13, 0] }), [], now);
	const busyOutput = trackerMachineStatus(sample({ load: [0, 9, 0] }), [], now);
	const okOutput = trackerMachineStatus(sample({ load: [20, 8, 20] }), [], now);
	expect(overloadedOutput).toEqual({
		status: 'overloaded',
		reasons: ['5-min load 13 > 12 (1.5x 8 cores)'],
		age_s: 60
	});
	expect(busyOutput).toEqual({
		status: 'busy',
		reasons: ['5-min load 9 > 8 (1x 8 cores)'],
		age_s: 60
	});
	expect(okOutput.status).toBe('ok');
	record('load-thresholds', 'trackerMachineStatus', [
		{
			name: 'five-minute load 13 on 8 cores',
			input: { load: [0, 13, 0] },
			output: overloadedOutput
		},
		{ name: 'five-minute load 9 on 8 cores', input: { load: [0, 9, 0] }, output: busyOutput },
		{
			name: '5-min load 8 with 1-min and 15-min load 20',
			input: { load: [20, 8, 20] },
			output: okOutput
		}
	]);
});

test('Low reclaimable memory and low disk space give busy with reasons', () => {
	const ramOutput = trackerMachineStatus(
		sample({
			ram: { available_pct: 50, available_mb: 8192, total_mb: 16384, pressure_free_pct: 12 }
		}),
		[],
		now
	);
	const diskOutput = trackerMachineStatus(
		sample({ disks: [{ mount: '/', total_gb: 500, free_gb: 25, free_pct: 3 }] }),
		[],
		now
	);
	expect(ramOutput).toEqual({
		status: 'busy',
		reasons: ['RAM available 12% < 15% (8 GB free)'],
		age_s: 60
	});
	expect(diskOutput).toEqual({ status: 'busy', reasons: ['disk / 25 GB free (3%)'], age_s: 60 });
	record('memory-and-disk', 'trackerMachineStatus', [
		{ name: 'reclaimable RAM at 12 percent', input: { pressure_free_pct: 12 }, output: ramOutput },
		{ name: 'root disk 25 GB free', input: { free_gb: 25, free_pct: 3 }, output: diskOutput }
	]);
});

test('Swap growth counts only under memory pressure', () => {
	const recent = [sample({ at: '2026-07-01T11:55:00.000Z', swap: { used_mb: 100 } })];
	const warnLatest = sample({
		ram: { available_pct: 50, available_mb: 8192, total_mb: 16384, pressure: 'warn' },
		swap: { used_mb: 700 }
	});
	const warnOutput = trackerMachineStatus(warnLatest, recent, now);
	const plainOutput = trackerMachineStatus(sample({ swap: { used_mb: 700 } }), recent, now);
	expect(warnOutput).toEqual({
		status: 'overloaded',
		reasons: ['macOS memory pressure warn', 'swap grew 600 MB in 10 min'],
		age_s: 60
	});
	expect(plainOutput.status).toBe('ok');
	record('swap-growth-under-pressure', 'trackerMachineStatus', [
		{
			name: 'swap grows 600 MB under warn pressure',
			input: { latest: warnLatest, recent },
			output: warnOutput
		},
		{
			name: 'same swap growth without pressure',
			input: { swap: 700 },
			output: plainOutput
		}
	]);
});

test('Utilization is clamped and roles follow node names', () => {
	const clamped = trackerActualUtilization({
		cpu_busy_pct: 120.4,
		ram: { available_pct: 40, pressure_free_pct: 30.4 }
	} as never);
	const unknownCpu = trackerActualUtilization({
		cpu_busy_pct: null,
		ram: { available_pct: 40 }
	} as never);
	const roles = ['grok-box', 'harbor-mbp-2', 'daniel-primary-mbp', 'x'].map((node) =>
		trackerMachineRole(node)
	);
	const macFlags = ['primary', 'runner', 'shared', 'other'].map((role) =>
		trackerMacRole(role as never)
	);
	expect(clamped).toEqual({ cpu: 100, ram: 70 });
	expect(unknownCpu).toEqual({ cpu: null, ram: 60 });
	expect(roles).toEqual(['shared', 'runner', 'primary', 'other']);
	expect(macFlags).toEqual([true, true, false, false]);
	record('utilization-and-roles', 'trackerActualUtilization', [
		{ name: 'CPU 120.4 and pressure free 30.4', input: { cpu_busy_pct: 120.4 }, output: clamped },
		{ name: 'CPU unknown and RAM available 40', input: { cpu_busy_pct: null }, output: unknownCpu },
		{ name: 'roles for four node names', input: { nodes: 4 }, output: roles },
		{ name: 'Mac role flags for four roles', input: { roles: 4 }, output: macFlags }
	]);
});

test('Mac RAM slots and session holds ignore load on Macs', () => {
	const slots = [50, 25, null].map((free) => trackerMacSessionRamSlots(8192, free));
	const reported = trackerMacReportedRamSlots({ total_mb: 16384, available_pct: 50 } as never);
	const row = {
		status: 'overloaded',
		role: 'primary',
		reasons: ['5-min load 13 > 12 (1.5x 8 cores)', 'macOS memory pressure critical']
	};
	const primaryHold = trackerSessionOverload(row as never);
	const sharedHold = trackerSessionOverload({ ...row, role: 'shared' } as never);
	const busyHold = trackerSessionOverload({ ...row, status: 'busy' } as never);
	expect(slots).toEqual([4, 0, 0]);
	expect(reported).toBe(4);
	expect(primaryHold).toBe('macOS memory pressure critical');
	expect(sharedHold).toBe('5-min load 13 > 12 (1.5x 8 cores)');
	expect(busyHold).toBeUndefined();
	record('ram-slots-and-session-hold', 'trackerMacSessionRamSlots', [
		{ name: 'slots at 50, 25 and no free percent', input: [50, 25, null], output: slots },
		{ name: 'reported slots on 16 GB at 50 percent', input: { total_mb: 16384 }, output: reported },
		{ name: 'primary overload hold', input: { role: 'primary' }, output: primaryHold },
		{ name: 'shared overload hold', input: { role: 'shared' }, output: sharedHold },
		{ name: 'busy status has no hold', input: { status: 'busy' }, output: busyHold ?? null }
	]);
});
