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
		[
			DOOR_LOCK_PLAN,
			DOOR_LOCK_PLAN.replace('plan.json', 'plan-table.png'),
			DOOR_LOCK_PLAN.replace('plan.json', 'plan-table.phone.png')
		].sort()
	);
	expect(receipt.ask.sent[0]?.text).toContain(receipt.ask.commit);
	expect(await sidewaysScroll(receipt.tableHtmlPath)).toBe(0);
}, 60_000);

function pngSize(path: string): { width: number; height: number } {
	const bytes = readFileSync(path);
	return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

it('draws the plan sheet as one desktop page of square tiles that fits one screen', async () => {
	const root = repos.make('plan-factory-sheet-');
	approveDoorLockDesign(root);

	const receipt = await runFactoryPlan('DoorLock', { root, mock: true, item: 'it-980' });
	const html = readFileSync(receipt.tableHtmlPath, 'utf8');
	expect(html).not.toMatch(/<table|<th|<td|<ul|<li/);
	for (const label of ['In', 'Out', 'Errors', 'Tests', 'Covers', 'Uses', 'Used by']) {
		expect(html).not.toContain(`<b>${label}</b>`);
	}
	const tiles = html.match(/<section class="tile step[ "]/g) ?? [];
	expect(tiles).toHaveLength(receipt.parts.length);
	const positions = receipt.parts.map((part) => html.indexOf(`data-step="${part.stepId}"`));
	for (const part of receipt.parts) {
		const at = positions[receipt.parts.indexOf(part)];
		const tile = html.slice(at, html.indexOf('</section>', at));
		expect(tile).toMatch(/class="chip (ai|code)">(AI|Code)</);
		expect(tile).toContain(part.contract.responsibility.split(/[.;]/)[0].slice(0, 20));
		for (const dep of part.dependsOn) {
			expect(html.indexOf(`data-step="${dep}"`)).toBeLessThan(at);
		}
	}

	const desktop = pngSize(receipt.tablePngPath!);
	expect(desktop.width).toBe(1440);
	expect(desktop.height).toBeLessThanOrEqual(1000);
	expect(receipt.phonePngPath).toBeTruthy();
	expect(pngSize(receipt.phonePngPath!).width).toBe(390);
	expect(await sidewaysScroll(receipt.tableHtmlPath)).toBe(0);
}, 60_000);

it('groups shared module tiles by exists, move to shared and new, tagged with the steps that use them', async () => {
	const root = repos.make('plan-factory-shared-');
	approveDoorLockDesign(root);

	const receipt = await runFactoryPlan('DoorLock', { root, mock: true, item: 'it-980' });
	const html = readFileSync(receipt.tableHtmlPath, 'utf8');
	const line = html.indexOf('data-area="line"');
	const groups = ['exists', 'move', 'new'].map((group) => html.indexOf(`data-group="${group}"`));
	expect(line).toBeGreaterThan(-1);
	expect(html.lastIndexOf('<section class="tile step')).toBeLessThan(
		html.indexOf('data-area="shared"')
	);

	const byId = new Map(receipt.sharedModules.map((mod) => [mod.id, mod]));
	expect(byId.get('factory-line-runner')).toMatchObject({
		status: 'exists',
		where: expect.stringContaining('packages/factory-runtime/')
	});
	expect(byId.get('model-call')).toMatchObject({ status: 'exists', usedBy: ['decide-unlock'] });
	for (const action of ['lock-actuator.set', 'audit-log.write']) {
		expect(byId.get(action)).toMatchObject({ status: 'new', usedBy: ['actuate-lock'] });
	}
	const stepNumber = new Map(receipt.parts.map((part) => [part.stepId, part]));
	for (const mod of receipt.sharedModules) {
		const at = html.indexOf(`data-shared="${mod.id}"`);
		const group = groups[['exists', 'move', 'new'].indexOf(mod.status)];
		expect(group).toBeGreaterThan(line);
		expect(at).toBeGreaterThan(group);
		const tile = html.slice(at, html.indexOf('</section>', at));
		if (mod.where) expect(tile).not.toContain(mod.where);
		const tags = tile.match(/class="use"/g) ?? [];
		expect(tags).toHaveLength(mod.usedBy.length > 0 ? mod.usedBy.length : 1);
		for (const step of mod.usedBy) expect(stepNumber.has(step)).toBe(true);
	}
	const plan = JSON.parse(readFileSync(receipt.planPath, 'utf8'));
	expect(plan.sharedModules).toEqual(receipt.sharedModules);
}, 60_000);
