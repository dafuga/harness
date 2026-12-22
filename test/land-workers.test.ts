import { tmpdir } from 'node:os';
import { expect, test } from 'vitest';
import { landingUnitWorkers } from '../src/commands/development-tooling/factory-command/LandFactory/landWorkers';
import { preferredUnitWorkers } from '../scripts/shared-checks/checkUnitWorkers';
import { mib } from '../src/core/execution-runtimes/resourceTypes';
import { snapshot } from './support/resourceFixture';

const idle = snapshot({
	memoryTotalBytes: 32_768 * mib,
	memoryAvailableBytes: 16_384 * mib
});

test('a landing keeps a share of a busy computer unless memory or a limit forbids it', async () => {
	const nuc = { ...idle, usableCores: 8, logicalCores: 8, cpuAvailableCores: 2 };
	const read = (sample: typeof idle) => ({ home: tmpdir(), snapshot: async () => sample });
	expect(await preferredUnitWorkers(read(nuc), {}, 24)).toBe(1);
	expect(await landingUnitWorkers(read(nuc), {}, 24)).toBe(4);
	// Load at the moment of asking no longer counts; cores and free memory do.
	const busy = { ...nuc, cpuAvailableCores: 0, memoryAvailableBytes: 48_000 * mib };
	expect(await landingUnitWorkers(read(busy), {}, 24)).toBe(6);
	expect(await landingUnitWorkers(read(nuc), {}, 2)).toBe(2);
	const lowMemory = { ...nuc, memoryAvailableBytes: 9_000 * mib };
	expect(await landingUnitWorkers(read(lowMemory), {}, 24)).toBe(1);
	const pressured = { ...nuc, memoryPressure: 'warning' as const };
	expect(await landingUnitWorkers(read(pressured), {}, 24)).toBe(1);
	const limit = { HARNESS_SHARED_CHECK_MAX_WORKERS: '1' };
	expect(await landingUnitWorkers(read(nuc), limit, 24)).toBe(1);
});
