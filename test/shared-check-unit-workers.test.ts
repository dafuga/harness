import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { resourceConfigSchema, mib } from '../src/core/execution-runtimes/resourceTypes';
import {
	preferredUnitWorkers,
	unitTestCommand,
	unitWorkerArguments,
	unitWorkerBudget
} from '../scripts/shared-checks/checkUnitWorkers';
import { snapshot } from './support/resourceFixture';

const check = { id: 'test:unit', command: unitTestCommand };
const idle = snapshot({
	usableCores: 10,
	logicalCores: 10,
	cpuAvailableCores: 10,
	memoryTotalBytes: 32_768 * mib,
	memoryAvailableBytes: 16_384 * mib
});

describe('shared release unit workers', () => {
	test('uses live CPU and memory headroom while keeping the 4-core / 8 GB reserve', () => {
		const config = resourceConfigSchema.parse({});
		expect(unitWorkerBudget(idle, config)).toBe(4);
		expect(unitWorkerBudget(idle, config, 2)).toBe(2);
		expect(unitWorkerBudget({ ...idle, cpuAvailableCores: 3.9 }, config)).toBe(1);
		expect(unitWorkerBudget({ ...idle, memoryAvailableBytes: 7_680 * mib }, config)).toBe(1);
		expect(unitWorkerBudget({ ...idle, status: 'unavailable' }, config)).toBe(1);
		const mac18 = {
			...idle,
			usableCores: 18,
			logicalCores: 18,
			cpuAvailableCores: 18,
			memoryTotalBytes: 36_864 * mib,
			memoryAvailableBytes: 28_672 * mib
		};
		expect(unitWorkerBudget(mac18, config)).toBe(10);
		expect(unitWorkerBudget({ ...mac18, cpuAvailableCores: 10 }, config)).toBe(6);
	});

	test('keeps the unit script exclusion and sets the runner cap explicitly', () => {
		const { scripts } = JSON.parse(readFileSync('package.json', 'utf8'));
		expect(scripts['test:unit']).toContain('vitest run --exclude "test/**/*.e2e.test.ts"');
		expect(unitWorkerArguments(check, 3)).toEqual([
			...unitTestCommand,
			'--maxWorkers=3',
			'--minWorkers=1'
		]);
		expect(unitWorkerArguments({ id: 'test:e2e', command: ['bun', 'run', 'test:e2e'] }, 3)).toEqual(
			['bun', 'run', 'test:e2e']
		);
	});
});

describe('shared check worker caps', () => {
	test('caps Playwright batch checks and honors HARNESS_SHARED_CHECK_MAX_WORKERS', async () => {
		expect(
			unitWorkerArguments(
				{
					id: 'batch:playwright:.:2',
					command: ['bun', 'x', '--no-install', 'playwright', 'test', 'a.spec.ts']
				},
				2
			)
		).toEqual(['bun', 'x', '--no-install', 'playwright', 'test', 'a.spec.ts', '--workers=2']);
		const home = mkdtempSync(join(tmpdir(), 'harness-workers-'));
		try {
			const resources = { home, snapshot: async () => idle };
			expect(await preferredUnitWorkers(resources, {})).toBe(4);
			expect(await preferredUnitWorkers(resources, {}, 2)).toBe(2);
			const env = { HARNESS_SHARED_CHECK_MAX_WORKERS: '1' };
			expect(await preferredUnitWorkers(resources, env)).toBe(1);
		} finally {
			rmSync(home, { recursive: true, force: true });
		}
	});
});
