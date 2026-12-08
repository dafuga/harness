import { existsSync, readFileSync } from 'node:fs';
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

function pngWidth(path: string): number {
	return readFileSync(path).readUInt32BE(16);
}

it('draws the plan review sheet as phone-width part cards in build order, not a table', async () => {
	const root = repos.make('plan-factory-sheet-');
	approveDoorLockDesign(root);

	const receipt = await runFactoryPlan('DoorLock', { root, mock: true, item: 'it-980' });
	const html = readFileSync(receipt.tableHtmlPath, 'utf8');
	expect(html).not.toMatch(/<table|<th|<td/);
	const cards = html.match(/<section class="part[ "]/g) ?? [];
	expect(cards).toHaveLength(receipt.parts.length);
	for (const label of ['In', 'Out', 'Errors', 'Test rows', 'Covers']) {
		expect(html).toContain(`<b>${label}</b>`);
	}
	const positions = receipt.parts.map((part) => html.indexOf(`data-step="${part.stepId}"`));
	for (const part of receipt.parts) {
		const at = positions[receipt.parts.indexOf(part)];
		for (const dep of part.dependsOn) {
			expect(html.indexOf(`data-step="${dep}"`)).toBeLessThan(at);
		}
	}
	expect(pngWidth(receipt.tablePngPath!)).toBe(390);
	expect(await sidewaysScroll(receipt.tableHtmlPath)).toBe(0);
}, 60_000);
