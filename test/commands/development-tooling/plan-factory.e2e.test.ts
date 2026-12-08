import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { runFactoryPlan } from '../../../src/commands/development-tooling/factory-command/factoryPlanRunner';
import { loadChromium } from '../../../src/services/planning-collaboration/design-canvas-service/loadChromium';
import { factoryRepos, git } from '../../support/factories/factoryDesignRepo';
import { DOOR_LOCK_PLAN, approveDoorLockDesign } from '../../support/factories/factoryPlanRepo';

const repos = factoryRepos();
afterEach(() => repos.cleanup());

async function sidewaysScroll(htmlPath: string): Promise<number> {
	const browser = await (await loadChromium(process.cwd())).launch();
	try {
		const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
		await page.goto(`file://${htmlPath}`);
		return await page.evaluate<number>(
			'document.documentElement.scrollWidth - document.documentElement.clientWidth'
		);
	} finally {
		await browser.close();
	}
}

it('runs harness plan factory DoorLock --mock end-to-end and renders the review table picture', async () => {
	const root = repos.make('plan-factory-e2e-');
	approveDoorLockDesign(root);

	const receipt = await runFactoryPlan('DoorLock', { root, mock: true, item: 'it-980' });
	expect(receipt.mode).toBe('MOCK');
	expect(receipt.costUsd).toBe(0);
	expect(receipt.paidCalls).toBe(0);
	expect(receipt.coverage.complete).toBe(true);
	expect(existsSync(receipt.planPath)).toBe(true);
	expect(existsSync(receipt.tableHtmlPath)).toBe(true);
	expect(receipt.tablePngPath).toBeTruthy();
	expect(existsSync(receipt.tablePngPath!)).toBe(true);
	expect(existsSync(join(root, 'harness.build.registry.json'))).toBe(true);

	const committed = git(root, 'show', '--name-only', '--format=', receipt.ask.commit).split('\n');
	expect(committed.sort()).toEqual(
		[DOOR_LOCK_PLAN, DOOR_LOCK_PLAN.replace('plan.json', 'plan-table.png')].sort()
	);
	expect(receipt.ask.sent[0]?.text).toContain(receipt.ask.commit);
	expect(await sidewaysScroll(receipt.tableHtmlPath)).toBe(0);
}, 60_000);
