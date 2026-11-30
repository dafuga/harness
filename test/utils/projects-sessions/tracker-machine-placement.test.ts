import { expect, test } from 'vitest';
import { assignTrackerLaunches } from '../../../src/services/projects-sessions/tracker-machine-service/assignTrackerLaunches';
import { trackerLaunchPlacement } from '../../../src/services/projects-sessions/tracker-machine-service/trackerLaunchPlacement';
import { fleet, fleetReport, peerNode } from '../../support/trackerFleetFixture';
import {
	placeTrackerWork,
	trackerObservedDemand
} from '../../../src/utils/projects-sessions/placeTrackerWork';
import {
	trackerMachineRole,
	trackerMachineStatus
} from '../../../src/utils/projects-sessions/trackerMachineStatus';
import type { TrackerResourceSample } from '../../../src/utils/projects-sessions/trackerMachine.types';
import { resourceSample } from '../../support/trackerMachineFixture';

const now = Date.parse('2026-11-26T12:00:00Z');
const minute = 60_000;
const learnedCodexDemand = { kind: 'codex', needsRamGB: 0.6, needsCores: 0.19 } as const;

function status(over: Partial<TrackerResourceSample>, recent: TrackerResourceSample[] = []) {
	return trackerMachineStatus(resourceSample(now, over), recent, now);
}

function row(node: string, over: Partial<TrackerResourceSample> = {}) {
	const sample = resourceSample(now, over);
	return {
		node,
		role: trackerMachineRole(node),
		...trackerMachineStatus(sample, [], now),
		sample
	};
}

test('judges a computer as ok, busy, overloaded or offline', () => {
	expect(status({}).status).toBe('ok');
	expect(status({ load: [1, 11, 1] }).status).toBe('busy');
	expect(status({ load: [1, 16, 1] })).toMatchObject({
		status: 'overloaded',
		reasons: ['5-min load 16 > 15 (1.5x 10 cores)']
	});
	const ram = resourceSample(now).ram;
	expect(status({ ram: { ...ram, available_pct: 5 } }).status).toBe('overloaded');
	expect(status({ ram: { ...ram, available_pct: 5, pressure_free_pct: 60 } }).status).toBe('ok');
	expect(status({ ram: { ...ram, pressure: 'critical' } }).status).toBe('overloaded');
	const earlier = resourceSample(Date.parse('2026-11-28T10:09:55.434Z'), {
		cores: 18,
		swap: { total_mb: 17_408, used_mb: 15_770 }
	});
	const recoveredAt = Date.parse('2026-11-28T10:19:23.423Z');
	const recovered = resourceSample(recoveredAt, {
		cores: 18,
		load: [6.3, 5.7, 5.2],
		ram: {
			total_mb: 36_864,
			used_mb: 24_558,
			available_mb: 12_306,
			available_pct: 33.4,
			pressure: 'normal',
			pressure_free_pct: 62
		},
		swap: { total_mb: 22_528, used_mb: 21_916 },
		disks: [{ mount: '/System/Volumes/Data', total_gb: 1858.1, free_gb: 76.6, free_pct: 4.1 }]
	});
	const underPressure = resourceSample(Date.parse('2026-11-28T10:14:08.644Z'), {
		...recovered,
		at: '2026-11-28T10:14:08.644Z',
		ram: { ...recovered.ram, pressure: 'warn', pressure_free_pct: 27 },
		swap: { total_mb: 22_528, used_mb: 21_617 }
	});
	expect(
		trackerMachineStatus(underPressure, [earlier], Date.parse(underPressure.at))
	).toMatchObject({
		status: 'overloaded',
		reasons: expect.arrayContaining(['swap grew 5847 MB in 10 min'])
	});
	expect(trackerMachineStatus(recovered, [earlier, underPressure], recoveredAt)).toEqual({
		status: 'ok',
		reasons: [],
		age_s: 0
	});
	const legacy = { ...recovered, ram: { ...recovered.ram, pressure: undefined } };
	expect(trackerMachineStatus(legacy, [earlier, underPressure], recoveredAt).status).toBe('ok');
	expect(trackerMachineStatus(resourceSample(now - 6 * minute), [], now).status).toBe('offline');
	expect(trackerMachineStatus(null, [], now).reasons).toEqual(['never reported a sample']);
});

test('absolute free space protects a disk; a low percentage alone does not', () => {
	const disk = { mount: '/', total_gb: 1000, free_gb: 60, free_pct: 6 };
	expect(status({ disks: [disk] }).status).toBe('ok');
	expect(status({ disks: [{ ...disk, free_gb: 25 }] }).status).toBe('busy');
	expect(status({ disks: [{ ...disk, free_gb: 19 }] }).status).toBe('overloaded');
});

test('fits demand to live CPU and RAM across different host shapes', () => {
	const primary = row('daniel-primary-mbp', {
		cores: 18,
		ram: { total_mb: 36_864, used_mb: 8192, available_mb: 28_672, available_pct: 78 }
	});
	const mb2 = row('harbor-mbp-2', { cores: 10 });
	const rows = [primary, mb2];
	expect(placeTrackerWork(rows, { kind: 'codex' }).recommended).toBe(mb2.node);
	expect(placeTrackerWork(rows, { kind: 'browser-tests' }).recommended).toBe(primary.node);
	expect(placeTrackerWork(rows, { needsRamGB: 200 }).recommended).toBeNull();
	const cpuBusy = row(primary.node, { ...primary.sample, cpu_busy_pct: 80 });
	expect(placeTrackerWork([cpuBusy, mb2], { kind: 'browser-tests' }).recommended).toBe(mb2.node);
	const reserved = new Map([[primary.node, { cores: 12, ramGB: 4 }]]);
	expect(placeTrackerWork(rows, { kind: 'browser-tests', reserved }).recommended).toBe(mb2.node);
	const samples = Array.from({ length: 4 }, (_, pid) =>
		resourceSample(now, {
			top_cpu: [
				{
					pid,
					label: `test-runner pid ${pid}`,
					kind: 'test-runner',
					cpu: 250,
					rss_mb: 3072,
					procs: 4
				}
			]
		})
	);
	expect(trackerObservedDemand('browser-tests', samples)).toEqual({ cores: 2.5, ramGB: 3 });
	expect(trackerObservedDemand('codex', samples)).toEqual({ cores: 0.25, ramGB: 1.5 });
	const busyPrimary = row(primary.node, {
		cores: 18,
		load: [22, 28.2, 25],
		cpu_busy_pct: 75,
		ram: {
			total_mb: 36_864,
			used_mb: 29_491,
			available_mb: 7373,
			available_pct: 20,
			pressure_free_pct: 42
		}
	});
	const mb2WithHeadroom = row(mb2.node, {
		load: [5.4, 5.4, 5.4],
		cpu_busy_pct: 15,
		ram: { total_mb: 65_536, used_mb: 19_456, available_mb: 46_080, available_pct: 70 }
	});
	const placement = placeTrackerWork([busyPrimary, mb2WithHeadroom], learnedCodexDemand);
	expect(placement.ranked.every(({ fits }) => fits)).toBe(true);
	expect(placement.recommended).toBe(mb2.node);
	const memoryBusy = row(mb2.node, {
		ram: { total_mb: 65_536, used_mb: 49_152, available_mb: 16_384, available_pct: 25 }
	});
	expect(placeTrackerWork([primary, memoryBusy], { kind: 'codex' }).recommended).toBe(primary.node);
});

test('never recommends an overloaded or offline computer', () => {
	const offline = {
		node: 'harbor-mbp-2',
		role: 'runner' as const,
		...trackerMachineStatus(null, [], now),
		sample: null
	};
	const busy = row('daniel-primary-mbp', { load: [20, 20, 20] });
	const placement = placeTrackerWork([offline, busy]);
	expect(placement.recommended).toBeNull();
	expect(placeTrackerWork([offline, busy], { kind: 'codex' }).recommended).toBe(
		'daniel-primary-mbp'
	);
	expect(placeTrackerWork([offline, busy], { kind: 'browser-tests' }).recommended).toBeNull();
	expect(placement.ranked.at(-1)).toMatchObject({ node: 'harbor-mbp-2', score: null });
});

test('previews only the eligible project hosts and waits when the NUC is full', () => {
	const nodes = fleet();
	try {
		const nuc = fleetReport(nodes, 'dcnuc3', ['harness', 'harbor'], 8);
		nuc.resources = resourceSample(nodes.clock.at, {
			cores: 8,
			ram: { total_mb: 63_488, used_mb: 4096, available_mb: 59_392, available_pct: 94 }
		});
		const mac = fleetReport(nodes, peerNode, ['harness', 'harbor']);
		nodes.hub.machines.ingest([nuc, mac]);
		const view = {
			machines: nodes.hub.machines,
			now: () => nodes.clock.at,
			samples: () => [nuc, mac]
		};
		const module = { agent: 'Harness', task_type: 'module-job', title: 'Run module worker' };
		expect(trackerLaunchPlacement(module, view)).toMatchObject({ node: 'dcnuc3' });
		expect(trackerLaunchPlacement({ agent: 'harbor' }, view)).toMatchObject({ node: peerNode });
		nuc.runner.capacity.freeSlots = 0;
		expect(trackerLaunchPlacement(module, view)).toBeUndefined();
		nodes.hub.store.appendLocal({
			itemId: 'old-target',
			fields: {
				...module,
				kind: 'task',
				status: 'open',
				auto: 'pending-token',
				computer: peerNode,
				launch_target: peerNode
			}
		});
		assignTrackerLaunches(view);
		expect(
			nodes.hub.store.database
				.prepare("SELECT auto, launch_target FROM items WHERE id = 'old-target'")
				.get()
		).toEqual({
			auto: 'pending-token',
			launch_target: 'dcnuc3'
		});
	} finally {
		nodes.close();
	}
});
