import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { resourcePolicy } from '../src/services/execution-runtimes/resource-queue-service/resource-policy/resourcePolicy';
import {
	heavyBrake,
	workerCap
} from '../output/built-factories/TestFactory/steps/prepare-env/electron-guard/policy';

test('brakes heavy work and caps node workers by free memory', () => {
	const base = { freePercent: 60, totalMiB: 36_000, sharedGroupMiB: 4000, render: null };
	expect(heavyBrake(base)).toBeNull();
	expect(heavyBrake({ ...base, freePercent: 19 })).toContain('under 20%');
	expect(heavyBrake({ ...base, sharedGroupMiB: 25_000 })).toContain('tmux group');
	expect(heavyBrake({ ...base, render: 77 })).toContain('heavy job');
	const gib = 1024 ** 3;
	const caps = [36, 17, 2].map((free) => workerCap(free * gib, 36 * gib));
	expect(caps).toEqual([Number.POSITIVE_INFINITY, 3, 1]);
});

test('every test and preview launch goes through the guard', () => {
	const repo = join(import.meta.dirname, '..');
	const files = execFileSync('git', ['grep', '-lE', '_electron\\.launch\\(', '--', 'packages'], {
		cwd: repo,
		encoding: 'utf8'
	});
	const calls = files
		.trim()
		.split('\n')
		.flatMap((file) => readFileSync(join(repo, file), 'utf8').split('_electron.launch(').slice(1));
	expect(calls.length).toBeGreaterThanOrEqual(6);
	expect(calls.filter((call) => !/^\s*guardedElectron\(/.test(call))).toEqual([]);
});

test('the resource gate starts no new heavy job while braked, and still starts small ones', () => {
	const job = (id: string, memoryMiB: number) =>
		({ id, memoryMiB, cpus: 1, state: 'queued', priority: 'agent-test', sequence: 1 }) as never;
	const gib = 1024 ** 3;
	const sample = {
		status: 'available',
		sampledAt: Date.now(),
		logicalCores: 8,
		usableCores: 8,
		cpuAvailableCores: 8,
		cpuUsedPercent: 0,
		memoryTotalBytes: 36 * gib,
		memoryAvailableBytes: 30 * gib,
		memoryPressure: 'normal',
		heavyBrake: 'Memory brake: 19% free'
	} as never;
	const config = {
		schemaVersion: 1,
		cpuReservePercent: 0,
		memoryReservePercent: 10,
		minMemoryReserveMiB: 1024,
		pollMs: 1000,
		staleSampleMs: 60_000
	} as never;
	expect(resourcePolicy([job('big', 2048)], sample, config)).toEqual({
		granted: [],
		reason: 'Memory brake: 19% free'
	});
	expect(resourcePolicy([job('big', 2048), job('small', 512)], sample, config).granted).toEqual([
		'small'
	]);
});
