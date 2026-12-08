import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { runFactoryPlan } from '../../../src/commands/development-tooling/factory-command/factoryPlanRunner';
import { loadDoorLockFixture } from '../../support/factories/doorLockFixture';

const tempDirs: string[] = [];
afterEach(() => {
	while (tempDirs.length > 0) rmSync(tempDirs.pop()!, { recursive: true, force: true });
});

it('runs harness plan factory DoorLock --mock end-to-end and renders the review table picture', async () => {
	const root = mkdtempSync(join(tmpdir(), 'plan-factory-e2e-'));
	tempDirs.push(root);
	const designDir = join(root, 'designs/factories/DoorLock');
	mkdirSync(designDir, { recursive: true });
	writeFileSync(join(designDir, 'factory.json'), JSON.stringify(loadDoorLockFixture(), null, '\t'));

	const receipt = await runFactoryPlan('DoorLock', { root, mock: true });
	expect(receipt.mode).toBe('MOCK');
	expect(receipt.costUsd).toBe(0);
	expect(receipt.coverage.complete).toBe(true);
	expect(existsSync(receipt.planPath)).toBe(true);
	expect(existsSync(receipt.tableHtmlPath)).toBe(true);
	expect(receipt.tablePngPath).toBeTruthy();
	expect(existsSync(receipt.tablePngPath!)).toBe(true);
	expect(existsSync(join(root, 'harness.build.registry.json'))).toBe(true);
}, 60_000);
