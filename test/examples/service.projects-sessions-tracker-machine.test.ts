import { test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { DatabaseSync } from 'node:sqlite';
import { TrackerMachineService } from '../../src/services/projects-sessions/TrackerMachineService';
import type { TrackerMachineSampler } from '../../src/services/projects-sessions/TrackerMachineService.types';
import { TrackerPersistenceService } from '../../src/services/projects-sessions/TrackerPersistenceService';
import { resourceSample } from '../support/trackerMachineFixture';

const start = 1780000000000;

function makeService(now: () => number, sampler?: TrackerMachineSampler) {
	const store = new TrackerPersistenceService(new DatabaseSync(':memory:'), 'hub');
	return new TrackerMachineService(store, { now, sampler });
}

function iso(at: number) {
	return new Date(at).toISOString();
}

function record(
	symbol: string,
	state: string,
	file: string,
	cases: Parameters<typeof recordExampleCases>[1]
) {
	recordExampleCases(
		{
			unitId: 'service.projects-sessions-tracker-machine',
			symbol: `TrackerMachineService.${symbol}`,
			state,
			evidence: 'examples-cases',
			file
		},
		cases
	);
}

test('empty fleet lists the store node as never reported', () => {
	const service = makeService(() => start);
	const rows = service.rows();
	expect(rows).toContainEqual({
		node: 'hub',
		role: 'other',
		status: 'offline',
		reasons: ['never reported a sample'],
		age_s: null,
		sample: null,
		remote_runs: 0,
		remote_run_refs: []
	});
	const nodes = rows.map((row) => row.node);
	for (const node of ['daniel-primary-mbp', 'harbor-mbp-2', 'grok-box']) {
		expect(nodes).toContain(node);
	}
	expect(nodes).toEqual([...nodes].sort());
	record('rows', 'empty-fleet-lists-the-store-node-as-offline', 'empty-fleet.json', [
		{ name: 'store node is listed offline', input: { now: start }, output: 'hub offline' }
	]);
});

test('sampleLocal throttles the sampler and records the reading', async () => {
	let t = start;
	const sample = resourceSample(t);
	const sampler = { sample: vi.fn(async () => sample) };
	const service = makeService(() => t, sampler);
	expect(await service.sampleLocal()).toEqual(sample);
	t += 59_999;
	expect(await service.sampleLocal()).toEqual(sample);
	expect(sampler.sample).toHaveBeenCalledTimes(1);
	t += 1;
	await service.sampleLocal();
	expect(sampler.sample).toHaveBeenCalledTimes(2);
	const hub = service.rows().find((row) => row.node === 'hub');
	expect(hub?.status).toBe('ok');
	expect(hub?.sample).toEqual(sample);
	expect(await makeService(() => start).sampleLocal()).toBeUndefined();
	record(
		'sampleLocal',
		'sample-local-uses-the-sampler-at-most-once-a-minute',
		'sample-local.json',
		[
			{ name: 'first call samples', input: { at: start }, output: 'reading' },
			{ name: 'within a minute reuses reading', input: { at: start + 59_999 }, output: 'reading' },
			{ name: 'at one minute samples again', input: { at: start + 60_000 }, output: 'reading' }
		]
	);
});

test('ingest stores valid peer resources only', () => {
	const now = start;
	const service = makeService(() => now);
	service.ingest([
		{ node: 'harbor-mbp-2', resources: resourceSample(now), at: iso(now) },
		{ node: 'hub', resources: resourceSample(now) },
		{ node: 'bad', resources: { nope: 1 } },
		'text',
		null,
		42
	]);
	const rows = service.rows();
	const harbor = rows.find((row) => row.node === 'harbor-mbp-2');
	expect(harbor?.status).toBe('ok');
	expect(harbor?.sample?.cores).toBe(10);
	expect(rows.find((row) => row.node === 'hub')?.status).toBe('offline');
	expect(rows.find((row) => row.node === 'bad')?.sample ?? null).toBeNull();
	record('ingest', 'ingest-records-peer-samples-and-ignores-bad-reports', 'ingest.json', [
		{ name: 'peer sample is recorded', input: 'harbor-mbp-2', output: 'ok' },
		{ name: 'own node report is ignored', input: 'hub', output: 'offline' },
		{ name: 'invalid resources are ignored', input: 'bad', output: 'absent' }
	]);
});

test('host-work leases count as remote runs on the destination host', () => {
	const now = start;
	const service = makeService(() => now);
	service.ingest([
		{
			node: 'harbor-mbp-2',
			at: iso(now),
			host_work: [
				{ run: 7, host: 'daniel-primary-mbp', expires_at: now + 60_000 },
				{ run: 8, host: 'daniel-primary-mbp', expires_at: now },
				{ run: 9, host: 'harbor-mbp-2', expires_at: now + 60_000 }
			]
		}
	]);
	const primary = service.rows().find((row) => row.node === 'daniel-primary-mbp');
	expect(primary?.remote_runs).toBe(1);
	expect(primary?.remote_run_refs).toEqual([{ node: 'harbor-mbp-2', id: 7 }]);
	record('rows', 'host-work-leases-count-as-remote-runs', 'host-work.json', [
		{ name: 'live lease counts once', input: { run: 7 }, output: 'remote_runs 1' },
		{ name: 'expired lease is dropped', input: { run: 8 }, output: 'dropped' },
		{ name: 'own-node lease is dropped', input: { run: 9 }, output: 'dropped' }
	]);
});

test('peerStartHold explains why a peer cannot take a session', () => {
	let now = start;
	const service = makeService(() => now);
	expect(service.peerStartHold('never-seen')).toBeNull();
	service.ingest([{ node: 'harbor-mbp-2', resources: resourceSample(now), at: iso(now) }]);
	expect(service.peerStartHold('harbor-mbp-2')).toBeNull();
	now += 200_000;
	expect(service.peerStartHold('harbor-mbp-2')).toBe('no fresh machine sample');
	expect(service.history('harbor-mbp-2', 1)).toHaveLength(1);
	record('peerStartHold', 'peer-start-hold-reasons', 'peer-start-hold.json', [
		{ name: 'unknown peer has no hold', input: 'never-seen', output: null },
		{ name: 'healthy fresh peer has no hold', input: 'harbor-mbp-2', output: null },
		{ name: 'stale sample holds', input: 'harbor-mbp-2', output: 'no fresh machine sample' }
	]);
});

test('peerStartHold reports insufficient RAM and overload', () => {
	const now = start;
	const low = makeService(() => now);
	low.ingest([
		{
			node: 'harbor-mbp-2',
			resources: resourceSample(now, {
				ram: { total_mb: 65_536, used_mb: 52_429, available_mb: 13_107, available_pct: 20 }
			}),
			at: iso(now)
		}
	]);
	expect(low.peerStartHold('harbor-mbp-2')).toBe(
		'harbor-mbp-2 has insufficient RAM for a new session'
	);
	const full = makeService(() => now);
	full.ingest([
		{
			node: 'harbor-mbp-2',
			resources: resourceSample(now, {
				ram: { total_mb: 65_536, used_mb: 65_536, available_mb: 0, available_pct: 0 }
			}),
			at: iso(now)
		}
	]);
	expect(full.peerStartHold('harbor-mbp-2')).toMatch(
		/^harbor-mbp-2 is overloaded: RAM available 0% < 10%/
	);
	record('peerStartHold', 'peer-start-hold-reasons', 'peer-start-hold-ram.json', [
		{ name: 'low RAM reserve holds', input: 'harbor-mbp-2 at 20% RAM', output: 'insufficient RAM' },
		{ name: 'exhausted RAM is overloaded', input: 'harbor-mbp-2 at 0% RAM', output: 'overloaded' }
	]);
});
