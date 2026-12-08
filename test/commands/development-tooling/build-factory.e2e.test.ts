import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { runFactoryBuild } from '../../../src/commands/development-tooling/factory-command/factoryBuildRunner';
import { loadDoorLockFixture } from '../../support/factories/doorLockFixture';

const tempDirs: string[] = [];
afterEach(() => {
	while (tempDirs.length > 0) rmSync(tempDirs.pop()!, { recursive: true, force: true });
});

it('runs harness build factory DoorLock --mock end-to-end offline in dependency waves', async () => {
	const root = mkdtempSync(join(tmpdir(), 'build-factory-e2e-'));
	tempDirs.push(root);
	const designDir = join(root, 'designs/factories/DoorLock');
	mkdirSync(designDir, { recursive: true });
	writeFileSync(join(designDir, 'factory.json'), JSON.stringify(loadDoorLockFixture(), null, '\t'));

	const receipt = await runFactoryBuild('DoorLock', { root, mock: true });
	expect(receipt.mode).toBe('MOCK');
	expect(receipt.status).toBe('complete');
	expect(receipt.costUsd).toBe(0);
	expect(receipt.paidCalls).toBe(0);
	expect(receipt.waves.length).toBeGreaterThanOrEqual(3);
	expect(receipt.steps.length).toBe(5);
	for (const step of receipt.steps) {
		expect(step.status).toBe('passed');
		expect(step.lanes.length).toBeGreaterThan(0);
		expect(existsSync(step.modulePath)).toBe(true);
		expect(existsSync(step.judgeRowsPath)).toBe(true);
	}
	expect(existsSync(receipt.receiptPath)).toBe(true);
}, 30_000);
